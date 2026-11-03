-- AltynFarmHub - миграция 0005: служебный аккаунт администратора.
-- Администратор - это не роль, а флаг у одного конкретного профиля.
-- Такой профиль получает полный доступ ко всем данным сервиса.
--
-- Применение: SQL Editor в панели Supabase.
-- Логин администратора: admin@altynfarm.demo
-- Пароль: admin12345  (смените после первого входа)

-- ------------------------------------------------------------
-- 1. Флаг администратора
-- ------------------------------------------------------------
alter table public.profiles add column if not exists is_admin boolean not null default false;

-- ------------------------------------------------------------
-- 2. Помощник (SECURITY DEFINER, чтобы не было рекурсии в RLS)
-- ------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

-- ------------------------------------------------------------
-- 3. Полный доступ администратора ко всем таблицам
--    Политики складываются по «или», поэтому обычные правила
--    продолжают действовать для остальных пользователей.
-- ------------------------------------------------------------
drop policy if exists profiles_admin_all on public.profiles;
create policy profiles_admin_all on public.profiles
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists groups_admin_all on public.groups;
create policy groups_admin_all on public.groups
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists group_members_admin_all on public.group_members;
create policy group_members_admin_all on public.group_members
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists tasks_admin_all on public.tasks;
create policy tasks_admin_all on public.tasks
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists journal_admin_all on public.journal_entries;
create policy journal_admin_all on public.journal_entries
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists rooms_admin_all on public.rooms;
create policy rooms_admin_all on public.rooms
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists room_members_admin_all on public.room_members;
create policy room_members_admin_all on public.room_members
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists messages_admin_all on public.messages;
create policy messages_admin_all on public.messages
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists notifications_admin_all on public.notifications;
create policy notifications_admin_all on public.notifications
  for all using (public.is_admin()) with check (public.is_admin());

-- ------------------------------------------------------------
-- 4. Служебный аккаунт администратора
--    Токен-колонки заполняем пустыми строками, иначе вход вернёт
--    "Database error querying schema".
-- ------------------------------------------------------------
do $$
declare
  v_admin uuid;
begin
  -- pgcrypto в Supabase живёт в схеме extensions - добавляем её в поиск пути.
  perform set_config('search_path', 'public, extensions', true);

  -- Аккаунт уже есть: достаточно выставить флаг.
  if exists (select 1 from auth.users where email = 'admin@altynfarm.demo') then
    update public.profiles
      set is_admin = true
      where id = (select id from auth.users where email = 'admin@altynfarm.demo');
    raise notice 'Аккаунт администратора уже существует, флаг обновлён.';
    return;
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  ) values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'admin@altynfarm.demo', crypt('admin12345', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"name":"Администратор","role":"farmer","terms_accepted":true}'::jsonb, now(), now(),
    '', '', '', ''
  ) returning id into v_admin;

  insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
  values (
    gen_random_uuid(), v_admin,
    json_build_object('sub', v_admin::text, 'email', 'admin@altynfarm.demo')::jsonb,
    'email', v_admin::text, now(), now(), now()
  )
  on conflict do nothing;

  update public.profiles set is_admin = true where id = v_admin;

  raise notice 'Аккаунт администратора создан: admin@altynfarm.demo';
end $$;
