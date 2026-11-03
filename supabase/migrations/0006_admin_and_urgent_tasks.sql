-- AltynFarmHub - миграция 0006: администратор Айдар и приоритетные задачи.
-- 1) Айдар Сериков становится администратором (и больше не считается фермером).
-- 2) Создаётся новый аккаунт фермера взамен.
-- 3) У задач появляется признак приоритета: такая задача красная,
--    а уведомление о ней получают все сотрудники.
--
-- Логины (сменить пароли после первого входа):
--   Администратор: farmer@altynfarm.demo  / demo1234   (Айдар Сериков)
--   Фермер:        farmer2@altynfarm.demo / demo1234   (новый аккаунт)

-- ------------------------------------------------------------
-- 1. Признак приоритетной задачи
-- ------------------------------------------------------------
alter table public.tasks add column if not exists is_urgent boolean not null default false;

-- ------------------------------------------------------------
-- 2. Аккаунты: администратор и новый фермер
-- ------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_farmer uuid;
begin
  -- pgcrypto в Supabase живёт в схеме extensions - добавляем её в поиск пути.
  perform set_config('search_path', 'public, extensions', true);

  -- Аккаунт Айдара (бывший фермер) - теперь администратор.
  select id into v_admin from auth.users where email = 'farmer@altynfarm.demo';

  -- Новый аккаунт фермера.
  if not exists (select 1 from auth.users where email = 'farmer2@altynfarm.demo') then
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new
    ) values (
      '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
      'farmer2@altynfarm.demo', crypt('demo1234', gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"name":"Ерлан Ахметов","role":"farmer","terms_accepted":true}'::jsonb, now(), now(),
      '', '', '', ''
    ) returning id into v_farmer;

    insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
    values (
      gen_random_uuid(), v_farmer,
      json_build_object('sub', v_farmer::text, 'email', 'farmer2@altynfarm.demo')::jsonb,
      'email', v_farmer::text, now(), now(), now()
    )
    on conflict do nothing;
  else
    select id into v_farmer from auth.users where email = 'farmer2@altynfarm.demo';
  end if;

  -- Айдар - администратор.
  if v_admin is not null then
    update public.profiles set is_admin = true where id = v_admin;
  end if;

  -- Служебный аккаунт из миграции 0005 больше не нужен: администратор один.
  delete from auth.users where email = 'admin@altynfarm.demo';

  -- Группы Айдара переходят новому фермеру, чтобы у него была своя команда.
  if v_admin is not null and v_farmer is not null then
    update public.groups set owner_id = v_farmer where owner_id = v_admin;
    insert into public.group_members (group_id, user_id)
      select g.id, v_farmer from public.groups g where g.owner_id = v_farmer
      on conflict do nothing;
  end if;

  raise notice 'Администратор: farmer@altynfarm.demo, новый фермер: farmer2@altynfarm.demo';
end $$;

-- ------------------------------------------------------------
-- 3. Уведомления: приоритетная задача - всем сотрудникам
-- ------------------------------------------------------------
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

  if new.is_urgent then
    -- Приоритетная (красная) задача: сообщение получают все сотрудники, кроме автора.
    insert into public.notifications (user_id, text)
    select p.id, 'СРОЧНО: ' || new.title
    from public.profiles p
    where p.id <> coalesce(new.created_by, '00000000-0000-0000-0000-000000000000'::uuid);
  elsif new.assignee_id is not null
        and assignee_changed
        and new.assignee_id <> coalesce(new.created_by, '00000000-0000-0000-0000-000000000000'::uuid)
  then
    insert into public.notifications (user_id, text)
    values (new.assignee_id, 'Новая задача: ' || new.title);
  end if;

  return new;
end;
$$;
