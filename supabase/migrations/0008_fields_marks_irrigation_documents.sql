-- AltynFarmHub - миграция 0008: границы полей, метки на карте,
-- график полива и документы.
--
-- Все новые сущности привязаны к команде (team_id) и защищены RLS:
-- пользователь видит только данные своей команды.
-- Файлы и фото лежат в приватных бакетах Storage, путь начинается с team_id.

-- ============================================================
-- 1. Команды и состав команд
-- ============================================================
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Хозяйство',
  created_at timestamptz not null default now()
);

create table if not exists public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create index if not exists team_members_user_idx on public.team_members (user_id);

-- ------------------------------------------------------------
-- Помощники (SECURITY DEFINER, чтобы не было рекурсии в RLS)
-- ------------------------------------------------------------
create or replace function public.my_team_ids()
returns setof uuid
language sql
security definer
stable
set search_path = public
as $$
  select team_id from public.team_members where user_id = auth.uid();
$$;

create or replace function public.my_team()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    (select team_id from public.team_members where user_id = auth.uid() order by created_at asc, team_id asc limit 1),
    (select id from public.teams order by created_at asc, id asc limit 1)
  );
$$;

create or replace function public.is_team_member(tid uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.team_members where team_id = tid and user_id = auth.uid()
  );
$$;

-- ------------------------------------------------------------
-- RLS команд
-- ------------------------------------------------------------
alter table public.teams enable row level security;
alter table public.team_members enable row level security;

drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams
  for select using (id in (select public.my_team_ids()) or public.is_admin());

drop policy if exists teams_admin_all on public.teams;
create policy teams_admin_all on public.teams
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists team_members_select on public.team_members;
create policy team_members_select on public.team_members
  for select using (team_id in (select public.my_team_ids()) or user_id = auth.uid() or public.is_admin());

drop policy if exists team_members_admin_all on public.team_members;
create policy team_members_admin_all on public.team_members
  for all using (public.is_admin()) with check (public.is_admin());

-- ------------------------------------------------------------
-- Данные: одна команда по умолчанию + все существующие профили в неё
-- ------------------------------------------------------------
insert into public.teams (name)
select 'Хозяйство'
where not exists (select 1 from public.teams);

insert into public.team_members (team_id, user_id)
select (select id from public.teams order by created_at asc, id asc limit 1), p.id
from public.profiles p
on conflict do nothing;

-- Новый профиль автоматически попадает в команду по умолчанию.
create or replace function public.handle_new_profile_team()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  tid uuid;
begin
  select id into tid from public.teams order by created_at asc, id asc limit 1;
  if tid is not null then
    insert into public.team_members (team_id, user_id) values (tid, new.id)
    on conflict do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists on_profile_team on public.profiles;
create trigger on_profile_team
  after insert on public.profiles
  for each row execute function public.handle_new_profile_team();

-- ============================================================
-- 2. Границы полей
-- ============================================================
create table if not exists public.fields (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null default public.my_team() references public.teams (id) on delete cascade,
  name text not null,
  crop text not null default 'other',
  color text not null default '#1c6b3c',
  area_ha numeric(12, 2),
  geometry jsonb,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists fields_team_idx on public.fields (team_id);

alter table public.fields enable row level security;

drop policy if exists fields_select on public.fields;
create policy fields_select on public.fields
  for select using (public.is_team_member(team_id) or public.is_admin());

-- Рисовать и менять границы может только роль «Фермер» (в своей команде).
drop policy if exists fields_insert on public.fields;
create policy fields_insert on public.fields
  for insert with check (
    public.is_team_member(team_id) and (public.is_farmer() or public.is_admin())
  );

drop policy if exists fields_update on public.fields;
create policy fields_update on public.fields
  for update using (
    public.is_team_member(team_id) and (public.is_farmer() or public.is_admin())
  ) with check (
    public.is_team_member(team_id) and (public.is_farmer() or public.is_admin())
  );

drop policy if exists fields_delete on public.fields;
create policy fields_delete on public.fields
  for delete using (
    public.is_team_member(team_id) and (public.is_farmer() or public.is_admin())
  );

-- ============================================================
-- 3. Метки на карте
-- ============================================================
create table if not exists public.field_marks (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null default public.my_team() references public.teams (id) on delete cascade,
  field_id uuid references public.fields (id) on delete set null,
  type text not null check (type in ('pests', 'gully', 'weeds', 'other')),
  severity text not null check (severity in ('low', 'medium', 'critical')),
  note text,
  photo_path text,
  lat double precision not null,
  lng double precision not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists field_marks_team_idx on public.field_marks (team_id, created_at desc);
create index if not exists field_marks_field_idx on public.field_marks (field_id);

alter table public.field_marks enable row level security;

drop policy if exists marks_select on public.field_marks;
create policy marks_select on public.field_marks
  for select using (public.is_team_member(team_id) or public.is_admin());

-- Поставить метку может любой работник команды.
drop policy if exists marks_insert on public.field_marks;
create policy marks_insert on public.field_marks
  for insert with check (
    public.is_team_member(team_id)
    and (created_by = auth.uid() or public.is_admin())
  );

drop policy if exists marks_update on public.field_marks;
create policy marks_update on public.field_marks
  for update using (
    public.is_team_member(team_id) and (created_by = auth.uid() or public.is_farmer() or public.is_admin())
  ) with check (
    public.is_team_member(team_id) and (created_by = auth.uid() or public.is_farmer() or public.is_admin())
  );

drop policy if exists marks_delete on public.field_marks;
create policy marks_delete on public.field_marks
  for delete using (
    public.is_team_member(team_id) and (created_by = auth.uid() or public.is_farmer() or public.is_admin())
  );

-- ============================================================
-- 4. График полива
-- ============================================================
create table if not exists public.irrigation_plans (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null default public.my_team() references public.teams (id) on delete cascade,
  field_id uuid not null references public.fields (id) on delete cascade,
  planned_at timestamptz not null,
  planned_liters numeric(14, 2) not null default 0,
  method text not null default 'sprinkler' check (method in ('sprinkler', 'drip', 'flood', 'other')),
  assignee_id uuid references public.profiles (id) on delete set null,
  status text not null default 'planned' check (status in ('planned', 'done')),
  actual_liters numeric(14, 2),
  done_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists irrigation_team_idx on public.irrigation_plans (team_id, planned_at);
create index if not exists irrigation_assignee_idx on public.irrigation_plans (assignee_id);

alter table public.irrigation_plans enable row level security;

drop policy if exists irrigation_select on public.irrigation_plans;
create policy irrigation_select on public.irrigation_plans
  for select using (public.is_team_member(team_id) or public.is_admin());

-- Создаёт записи фермер (или администратор).
drop policy if exists irrigation_insert on public.irrigation_plans;
create policy irrigation_insert on public.irrigation_plans
  for insert with check (
    public.is_team_member(team_id) and (public.is_farmer() or public.is_admin())
  );

-- Менять может фермер, автор записи или назначенный исполнитель (отметка «Выполнено»).
drop policy if exists irrigation_update on public.irrigation_plans;
create policy irrigation_update on public.irrigation_plans
  for update using (
    public.is_team_member(team_id)
    and (public.is_farmer() or created_by = auth.uid() or assignee_id = auth.uid() or public.is_admin())
  ) with check (
    public.is_team_member(team_id)
    and (public.is_farmer() or created_by = auth.uid() or assignee_id = auth.uid() or public.is_admin())
  );

drop policy if exists irrigation_delete on public.irrigation_plans;
create policy irrigation_delete on public.irrigation_plans
  for delete using (
    public.is_team_member(team_id) and (public.is_farmer() or created_by = auth.uid() or public.is_admin())
  );

-- ============================================================
-- 5. Документы
-- ============================================================
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null default public.my_team() references public.teams (id) on delete cascade,
  name text not null,
  category text not null default 'other'
    check (category in ('contract', 'insurance', 'certificate', 'permit', 'invoice', 'other')),
  expires_at date,
  field_id uuid references public.fields (id) on delete set null,
  file_path text not null,
  file_size bigint,
  mime_type text,
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists documents_team_idx on public.documents (team_id, created_at desc);
create index if not exists documents_expires_idx on public.documents (expires_at);

alter table public.documents enable row level security;

-- Категорию «Договор» видит только фермер, остальные категории - все в команде.
drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents
  for select using (
    public.is_admin()
    or (
      public.is_team_member(team_id)
      and (category <> 'contract' or public.is_farmer())
    )
  );

drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents
  for insert with check (
    public.is_team_member(team_id)
    and (uploaded_by = auth.uid() or public.is_admin())
    and (category <> 'contract' or public.is_farmer() or public.is_admin())
  );

drop policy if exists documents_delete on public.documents;
create policy documents_delete on public.documents
  for delete using (
    public.is_team_member(team_id)
    and (public.is_farmer() or uploaded_by = auth.uid() or public.is_admin())
  );

-- ============================================================
-- 6. Уведомления: локализуемые тексты и защита от дублей
-- ============================================================
alter table public.notifications add column if not exists key text;
alter table public.notifications add column if not exists data jsonb;
alter table public.notifications add column if not exists dedupe_key text;

create unique index if not exists notifications_dedupe_key_idx on public.notifications (dedupe_key);

-- Критичная метка -> уведомление фермеру и технологу команды.
create or replace function public.handle_mark_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  fname text;
begin
  if new.severity <> 'critical' then
    return new;
  end if;

  select name into fname from public.fields where id = new.field_id;

  insert into public.notifications (user_id, key, data, text, dedupe_key)
  select p.id,
         'notif.mark_critical',
         jsonb_build_object('type', new.type, 'field', coalesce(fname, '')),
         'Критичная метка на карте',
         'mark-' || new.id::text || '-' || p.id::text
  from public.profiles p
  join public.team_members tm on tm.user_id = p.id and tm.team_id = new.team_id
  where p.role in ('farmer', 'technologist')
  on conflict (dedupe_key) do nothing;

  return new;
end;
$$;

drop trigger if exists on_mark_notify on public.field_marks;
create trigger on_mark_notify
  after insert on public.field_marks
  for each row execute function public.handle_mark_notify();

-- Напоминания о сроке действия документов: за 30 и 7 дней и после истечения.
-- Функция идемпотентна (защита dedupe_key) и вызывается из интерфейса.
create or replace function public.check_document_expiry()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  stage text;
  who record;
  nkey text;
begin
  for r in
    select d.id, d.name, d.expires_at, d.team_id
    from public.documents d
    where d.expires_at is not null
      and d.team_id in (select public.my_team_ids())
  loop
    if r.expires_at < current_date then
      stage := 'expired';
    elsif r.expires_at <= current_date + 7 then
      stage := '7';
    elsif r.expires_at <= current_date + 30 then
      stage := '30';
    else
      stage := null;
    end if;

    if stage is null then
      continue;
    end if;

    nkey := case stage
      when '30' then 'notif.doc_expiring_30'
      when '7' then 'notif.doc_expiring_7'
      else 'notif.doc_expired'
    end;

    for who in
      select p.id
      from public.profiles p
      join public.team_members tm on tm.user_id = p.id and tm.team_id = r.team_id
      where p.role = 'farmer'
    loop
      insert into public.notifications (user_id, key, data, text, dedupe_key)
      values (
        who.id,
        nkey,
        jsonb_build_object('name', r.name, 'date', to_char(r.expires_at, 'DD.MM.YYYY')),
        'Срок документа',
        'doc-' || r.id::text || '-' || stage || '-' || who.id::text
      )
      on conflict (dedupe_key) do nothing;
    end loop;
  end loop;
end;
$$;

-- ============================================================
-- 7. Приватные бакеты Storage и доступ
--    Путь: {team_id}/photos/...  и  {team_id}/{files|contracts}/...
-- ============================================================
insert into storage.buckets (id, name, public)
values ('field-photos', 'field-photos', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

-- Фото меток: доступ у членов команды (первая папка пути = team_id).
drop policy if exists field_photos_select on storage.objects;
create policy field_photos_select on storage.objects
  for select to authenticated using (
    bucket_id = 'field-photos'
    and (storage.foldername(name))[1] in (select t::text from public.my_team_ids() t)
  );

drop policy if exists field_photos_insert on storage.objects;
create policy field_photos_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'field-photos'
    and (storage.foldername(name))[1] in (select t::text from public.my_team_ids() t)
  );

drop policy if exists field_photos_delete on storage.objects;
create policy field_photos_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'field-photos'
    and (storage.foldername(name))[1] in (select t::text from public.my_team_ids() t)
  );

-- Документы: общие файлы видит команда, договоры - только фермер.
drop policy if exists documents_storage_select on storage.objects;
create policy documents_storage_select on storage.objects
  for select to authenticated using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] in (select t::text from public.my_team_ids() t)
    and (
      (storage.foldername(name))[2] = 'files'
      or ((storage.foldername(name))[2] = 'contracts' and public.is_farmer())
    )
  );

drop policy if exists documents_storage_insert on storage.objects;
create policy documents_storage_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] in (select t::text from public.my_team_ids() t)
    and (
      (storage.foldername(name))[2] = 'files'
      or ((storage.foldername(name))[2] = 'contracts' and public.is_farmer())
    )
  );

drop policy if exists documents_storage_delete on storage.objects;
create policy documents_storage_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] in (select t::text from public.my_team_ids() t)
    and (
      (storage.foldername(name))[2] = 'files'
      or ((storage.foldername(name))[2] = 'contracts' and public.is_farmer())
    )
  );
