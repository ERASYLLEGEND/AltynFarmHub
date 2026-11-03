-- AltynFarmHub - миграция 0002: Row Level Security
-- Правила доступа:
--   профиль: сам пользователь, люди из его команды, фермер (база работников);
--   сообщения: только участники комнаты;
--   задачи и журнал: исполнитель, автор, владелец и члены группы;
--   группы: правит только владелец;
--   уведомления: только адресат.

-- ------------------------------------------------------------
-- Дополнительные помощники (SECURITY DEFINER)
-- ------------------------------------------------------------
create or replace function public.current_user_role()
returns text
language sql
security definer
stable
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_farmer()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce((select role from public.profiles where id = auth.uid()) = 'farmer', false);
$$;

-- есть ли общая комната чата у текущего пользователя и пользователя uid
create or replace function public.shares_room_with(uid uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.room_members a
    join public.room_members b on a.room_id = b.room_id
    where a.user_id = auth.uid() and b.user_id = uid
  );
$$;

create or replace function public.is_group_owner(gid uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.groups where id = gid and owner_id = auth.uid()
  );
$$;

-- ------------------------------------------------------------
-- Включаем RLS
-- ------------------------------------------------------------
alter table public.profiles        enable row level security;
alter table public.groups          enable row level security;
alter table public.group_members   enable row level security;
alter table public.tasks           enable row level security;
alter table public.journal_entries enable row level security;
alter table public.rooms           enable row level security;
alter table public.room_members    enable row level security;
alter table public.messages        enable row level security;
alter table public.notifications   enable row level security;

-- ------------------------------------------------------------
-- profiles
-- ------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select using (
    auth.uid() = id
    or public.shares_group_with(id)
    or public.shares_room_with(id)
    or public.is_farmer()
  );

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles
  for delete using (auth.uid() = id);

-- ------------------------------------------------------------
-- groups
-- ------------------------------------------------------------
drop policy if exists groups_select on public.groups;
create policy groups_select on public.groups
  for select using (
    owner_id = auth.uid()
    or id in (select public.my_group_ids())
  );

drop policy if exists groups_insert on public.groups;
create policy groups_insert on public.groups
  for insert with check (owner_id = auth.uid());

drop policy if exists groups_update on public.groups;
create policy groups_update on public.groups
  for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists groups_delete on public.groups;
create policy groups_delete on public.groups
  for delete using (owner_id = auth.uid());

-- ------------------------------------------------------------
-- group_members
-- ------------------------------------------------------------
drop policy if exists group_members_select on public.group_members;
create policy group_members_select on public.group_members
  for select using (
    user_id = auth.uid()
    or group_id in (select public.my_group_ids())
    or public.is_group_owner(group_id)
  );

drop policy if exists group_members_insert on public.group_members;
create policy group_members_insert on public.group_members
  for insert with check (
    public.is_group_owner(group_id)
    or user_id = auth.uid()
  );

drop policy if exists group_members_delete on public.group_members;
create policy group_members_delete on public.group_members
  for delete using (
    public.is_group_owner(group_id)
    or user_id = auth.uid()
  );

-- ------------------------------------------------------------
-- tasks
-- ------------------------------------------------------------
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
  for select using (
    assignee_id = auth.uid()
    or created_by = auth.uid()
    or (group_id is not null and group_id in (select public.my_group_ids()))
    or (group_id is not null and public.is_group_owner(group_id))
  );

drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks
  for insert with check (created_by = auth.uid());

drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks
  for update using (
    created_by = auth.uid()
    or assignee_id = auth.uid()
    or (group_id is not null and group_id in (select public.my_group_ids()))
    or (group_id is not null and public.is_group_owner(group_id))
  ) with check (
    created_by = auth.uid()
    or assignee_id = auth.uid()
    or (group_id is not null and group_id in (select public.my_group_ids()))
    or (group_id is not null and public.is_group_owner(group_id))
  );

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks
  for delete using (created_by = auth.uid());

-- ------------------------------------------------------------
-- journal_entries
-- ------------------------------------------------------------
drop policy if exists journal_select on public.journal_entries;
create policy journal_select on public.journal_entries
  for select using (
    author_id = auth.uid()
    or public.shares_group_with(author_id)
  );

drop policy if exists journal_insert on public.journal_entries;
create policy journal_insert on public.journal_entries
  for insert with check (author_id = auth.uid());

drop policy if exists journal_update on public.journal_entries;
create policy journal_update on public.journal_entries
  for update using (author_id = auth.uid()) with check (author_id = auth.uid());

drop policy if exists journal_delete on public.journal_entries;
create policy journal_delete on public.journal_entries
  for delete using (author_id = auth.uid());

-- ------------------------------------------------------------
-- rooms (создание комнат выполняют SECURITY DEFINER функции и триггеры)
-- ------------------------------------------------------------
drop policy if exists rooms_select on public.rooms;
create policy rooms_select on public.rooms
  for select using (
    public.is_room_member(id)
    or (type = 'group' and public.is_group_owner(group_id))
  );

-- ------------------------------------------------------------
-- room_members
-- ------------------------------------------------------------
drop policy if exists room_members_select on public.room_members;
create policy room_members_select on public.room_members
  for select using (
    user_id = auth.uid()
    or public.is_room_member(room_id)
  );

drop policy if exists room_members_delete on public.room_members;
create policy room_members_delete on public.room_members
  for delete using (user_id = auth.uid());

-- ------------------------------------------------------------
-- messages
-- ------------------------------------------------------------
drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages
  for select using (public.is_room_member(room_id));

drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages
  for insert with check (
    author_id = auth.uid()
    and public.is_room_member(room_id)
  );

drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages
  for update using (author_id = auth.uid()) with check (author_id = auth.uid());

drop policy if exists messages_delete on public.messages;
create policy messages_delete on public.messages
  for delete using (author_id = auth.uid());

-- ------------------------------------------------------------
-- notifications
-- ------------------------------------------------------------
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
  for select using (user_id = auth.uid());

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications
  for delete using (user_id = auth.uid());

-- ------------------------------------------------------------
-- Realtime (безопасно добавляем таблицы в публикацию)
-- ------------------------------------------------------------
do $$
begin
  begin
    alter publication supabase_realtime add table public.messages;
  exception when others then raise notice 'messages: % (%)', sqlerrm, sqlstate;
  end;
  begin
    alter publication supabase_realtime add table public.notifications;
  exception when others then raise notice 'notifications: % (%)', sqlerrm, sqlstate;
  end;
  begin
    alter publication supabase_realtime add table public.tasks;
  exception when others then raise notice 'tasks: % (%)', sqlerrm, sqlstate;
  end;
end $$;
