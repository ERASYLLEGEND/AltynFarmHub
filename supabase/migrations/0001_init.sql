-- AltynFarmHub - миграция 0001: схема, триггеры, бизнес-логика
-- Демо-проект для конкурса AGROTECH BATTLE.
-- Применение: supabase db push  либо  SQL Editor в панели Supabase.

create extension if not exists pgcrypto;

-- ============================================================
-- 1. Таблицы
-- ============================================================

-- Профили. id совпадает с auth.users.id.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  role text not null default 'farmer'
    check (role in ('tractorist', 'technologist', 'storekeeper', 'farmer', 'logistic')),
  created_at timestamptz not null default now(),
  terms_accepted_at timestamptz
);

-- Группы (бригады). Владелец - фермер.
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Состав групп.
create table if not exists public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- Задачи.
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  due_date date,
  assignee_id uuid references public.profiles (id) on delete set null,
  group_id uuid references public.groups (id) on delete set null,
  done boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint tasks_target_check check (assignee_id is not null or group_id is not null)
);

-- Журнал: простои, заправки, влажность, температура, потери и т.д.
create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  role text not null,
  type text not null,
  value numeric,
  text text,
  created_at timestamptz not null default now()
);

-- Комнаты чата: общий чат команды, групповые, личные.
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('team', 'group', 'dm')),
  name text,
  group_id uuid references public.groups (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Одна общая комната на всю команду.
create unique index if not exists rooms_single_team_idx on public.rooms (type) where type = 'team';
-- Одна личная комната на пару участников (dm_key = отсортированные id через ":").
alter table public.rooms add column if not exists dm_key text;
create unique index if not exists rooms_dm_key_idx on public.rooms (dm_key) where type = 'dm';

create table if not exists public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  text text not null check (length(btrim(text)) > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  text text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

-- ============================================================
-- 2. Индексы
-- ============================================================
create index if not exists group_members_user_idx on public.group_members (user_id);
create index if not exists tasks_assignee_idx on public.tasks (assignee_id);
create index if not exists tasks_group_idx on public.tasks (group_id);
create index if not exists tasks_due_idx on public.tasks (due_date);
create index if not exists journal_author_idx on public.journal_entries (author_id, created_at desc);
create index if not exists messages_room_idx on public.messages (room_id, created_at desc);
create index if not exists room_members_user_idx on public.room_members (user_id);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

-- ============================================================
-- 3. Вспомогательные функции (SECURITY DEFINER, чтобы избежать рекурсии в RLS)
-- ============================================================

-- id групп, в которых состоит текущий пользователь
create or replace function public.my_group_ids()
returns setof uuid
language sql
security definer
stable
set search_path = public
as $$
  select group_id from public.group_members where user_id = auth.uid();
$$;

-- есть ли общая группа у текущего пользователя и пользователя uid
create or replace function public.shares_group_with(uid uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members a
    join public.group_members b on a.group_id = b.group_id
    where a.user_id = auth.uid() and b.user_id = uid
  );
$$;

-- состоит ли текущий пользователь в комнате
create or replace function public.is_room_member(rid uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.room_members
    where room_id = rid and user_id = auth.uid()
  );
$$;

-- создание/получение личной комнаты между двумя пользователями
create or replace function public.get_or_create_dm(other_user uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  key text;
  rid uuid;
begin
  if me is null then
    raise exception 'not authenticated';
  end if;
  if other_user = me then
    raise exception 'cannot create dm with self';
  end if;

  key := least(me::text, other_user::text) || ':' || greatest(me::text, other_user::text);

  select id into rid from public.rooms where type = 'dm' and dm_key = key;
  if rid is null then
    insert into public.rooms (type, dm_key) values ('dm', key) returning id into rid;
    insert into public.room_members (room_id, user_id) values (rid, me), (rid, other_user);
  end if;

  return rid;
end;
$$;

-- ============================================================
-- 4. Триггеры
-- ============================================================

-- 4.1 Новый пользователь -> профиль + общая комната команды
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_name text;
  new_role text;
  accepted boolean;
begin
  new_name := coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1));
  new_role := coalesce(nullif(new.raw_user_meta_data ->> 'role', ''), 'farmer');
  if new_role not in ('tractorist', 'technologist', 'storekeeper', 'farmer', 'logistic') then
    new_role := 'farmer';
  end if;
  accepted := coalesce((new.raw_user_meta_data ->> 'terms_accepted')::boolean, false);

  insert into public.profiles (id, name, role, terms_accepted_at)
  values (new.id, new_name, new_role, case when accepted then now() else null end)
  on conflict (id) do nothing;

  insert into public.room_members (room_id, user_id)
  select id, new.id from public.rooms where type = 'team'
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4.2 Новая группа -> общая комната группы + владелец в составе
create or replace function public.handle_new_group()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Комната группы создаётся первой: триггер добавления участника
  -- ищет её по group_id и сразу подключает владельца к чату группы.
  insert into public.rooms (type, name, group_id)
  values ('group', new.name, new.id);

  insert into public.group_members (group_id, user_id)
  values (new.id, new.owner_id)
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists on_group_created on public.groups;
create trigger on_group_created
  after insert on public.groups
  for each row execute function public.handle_new_group();

-- 4.3 Добавление в группу -> в комнату группы + уведомление
create or replace function public.handle_group_member_added()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  gname text;
  owner uuid;
begin
  select name, owner_id into gname, owner from public.groups where id = new.group_id;

  insert into public.room_members (room_id, user_id)
  select r.id, new.user_id from public.rooms r
  where r.type = 'group' and r.group_id = new.group_id
  on conflict do nothing;

  if new.user_id <> coalesce(owner, '00000000-0000-0000-0000-000000000000'::uuid) then
    insert into public.notifications (user_id, text)
    values (new.user_id, 'Вас добавили в группу: ' || coalesce(gname, 'без названия'));
  end if;

  return new;
end;
$$;

drop trigger if exists on_group_member_added on public.group_members;
create trigger on_group_member_added
  after insert on public.group_members
  for each row execute function public.handle_group_member_added();

-- 4.4 Новая задача -> уведомление исполнителю
create or replace function public.handle_task_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assignee_changed boolean;
begin
  if tg_op = 'INSERT' then
    assignee_changed := true;
  else
    assignee_changed := new.assignee_id is distinct from old.assignee_id;
  end if;

  if new.assignee_id is not null
     and assignee_changed
     and new.assignee_id <> coalesce(new.created_by, '00000000-0000-0000-0000-000000000000'::uuid)
  then
    insert into public.notifications (user_id, text)
    values (new.assignee_id, 'Новая задача: ' || new.title);
  end if;
  return new;
end;
$$;

drop trigger if exists on_task_notify on public.tasks;
create trigger on_task_notify
  after insert or update of assignee_id on public.tasks
  for each row execute function public.handle_task_notify();

-- 4.5 Новое сообщение -> уведомление участникам личных и групповых комнат
create or replace function public.handle_message_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  rtype text;
  rname text;
begin
  select type, coalesce(name, 'групповой чат') into rtype, rname
  from public.rooms where id = new.room_id;

  if rtype = 'team' then
    return new;
  end if;

  insert into public.notifications (user_id, text)
  select rm.user_id, 'Новое сообщение в ' || rname
  from public.room_members rm
  where rm.room_id = new.room_id and rm.user_id <> new.author_id;

  return new;
end;
$$;

drop trigger if exists on_message_notify on public.messages;
create trigger on_message_notify
  after insert on public.messages
  for each row execute function public.handle_message_notify();

-- 4.6 Смена роли -> вступления в групповую комнату при добавлении владельцем уже покрыты.

-- ============================================================
-- 5. Общая комната команды (создаётся один раз)
-- ============================================================
insert into public.rooms (type, name)
select 'team', 'Общий чат команды'
where not exists (select 1 from public.rooms where type = 'team');
