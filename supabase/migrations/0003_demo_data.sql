-- AltynFarmHub - миграция 0003: демонстрационные данные (опционально).
-- Создаёт 5 пользователей по одной роли, группу, задачи, записи журнала и сообщения.
-- Пароль у всех демо-аккаунтов: demo1234
--
-- ВНИМАНИЕ: файл напрямую пишет в служебную схему auth. Это удобно для демо,
-- но для рабочей среды создавайте пользователей обычной регистрацией в приложении.
-- Запускать только на пустом или тестовом проекте.

do $$
declare
  v_farmer uuid;
  v_tractor uuid;
  v_tech uuid;
  v_store uuid;
  v_logist uuid;
  v_group uuid;
  v_team_room uuid;
  v_group_room uuid;
begin
  -- pgcrypto в Supabase живёт в схеме extensions - добавляем её в поиск пути.
  perform set_config('search_path', 'public, extensions', true);

  -- Если демо-пользователи уже есть, повторно не создаём.
  if exists (select 1 from auth.users where email = 'farmer@altynfarm.demo') then
    raise notice 'Демо-данные уже загружены, миграция пропущена.';
    return;
  end if;

  -- 1. Пользователи (профили, состав общей комнаты создаются триггерами)
  -- Токен-колонки заполняем пустыми строками: иначе вход вернёт
  -- "Database error querying schema".
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  ) values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'farmer@altynfarm.demo', crypt('demo1234', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"name":"Айдар Сериков","role":"farmer","terms_accepted":true}'::jsonb, now(), now(),
    '', '', '', ''
  ) returning id into v_farmer;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  ) values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'tractor@altynfarm.demo', crypt('demo1234', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"name":"Николай Петров","role":"tractorist","terms_accepted":true}'::jsonb, now(), now(),
    '', '', '', ''
  ) returning id into v_tractor;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  ) values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'tech@altynfarm.demo', crypt('demo1234', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"name":"Гульнара Кабылова","role":"technologist","terms_accepted":true}'::jsonb, now(), now(),
    '', '', '', ''
  ) returning id into v_tech;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  ) values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'store@altynfarm.demo', crypt('demo1234', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"name":"Сергей Иванов","role":"storekeeper","terms_accepted":true}'::jsonb, now(), now(),
    '', '', '', ''
  ) returning id into v_store;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  ) values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'logist@altynfarm.demo', crypt('demo1234', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"name":"Дмитрий Кузнецов","role":"logistic","terms_accepted":true}'::jsonb, now(), now(),
    '', '', '', ''
  ) returning id into v_logist;

  -- 2. Идентичности для входа по email и паролю
  insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
  values
    (gen_random_uuid(), v_farmer,  json_build_object('sub', v_farmer::text,  'email', 'farmer@altynfarm.demo')::jsonb,  'email', v_farmer::text,  now(), now(), now()),
    (gen_random_uuid(), v_tractor, json_build_object('sub', v_tractor::text, 'email', 'tractor@altynfarm.demo')::jsonb, 'email', v_tractor::text, now(), now(), now()),
    (gen_random_uuid(), v_tech,    json_build_object('sub', v_tech::text,    'email', 'tech@altynfarm.demo')::jsonb,    'email', v_tech::text,    now(), now(), now()),
    (gen_random_uuid(), v_store,   json_build_object('sub', v_store::text,   'email', 'store@altynfarm.demo')::jsonb,   'email', v_store::text,   now(), now(), now()),
    (gen_random_uuid(), v_logist,  json_build_object('sub', v_logist::text,  'email', 'logist@altynfarm.demo')::jsonb,  'email', v_logist::text,  now(), now(), now())
  on conflict do nothing;

  -- 3. Группа (триггер создаёт комнату группы и добавляет владельца)
  insert into public.groups (name, owner_id)
  values ('Бригада 1', v_farmer)
  returning id into v_group;

  insert into public.group_members (group_id, user_id)
  values (v_group, v_tractor), (v_group, v_tech)
  on conflict do nothing;

  insert into public.group_members (group_id, user_id)
  values (v_group, v_store), (v_group, v_logist)
  on conflict do nothing;

  -- 4. Задачи
  insert into public.tasks (title, description, due_date, assignee_id, group_id, done, created_by)
  values
    ('Обработать поле Северное', 'Опрыскивание против сорняков, норма по техкарте.', current_date, null, v_group, false, v_farmer),
    ('Проверить влажность зерна', 'Замер по трем точкам склада номер 2.', current_date, v_tech, null, false, v_farmer),
    ('Заправить МТЗ-82', 'До полного бака, записать литры в журнал.', current_date, v_tractor, null, false, v_farmer),
    ('Обойти камеры хранения', 'Температура и влажность по каждой камере.', current_date, v_store, null, true, v_farmer),
    ('Подтвердить маршрут на элеватор', 'Согласовать время разгрузки.', current_date, v_logist, null, false, v_farmer),
    ('Подготовить технику к сезону', 'Проверить ремни и фильтры.', current_date + 3, null, v_group, false, v_farmer);

  -- 5. Записи журнала
  insert into public.journal_entries (author_id, role, type, value, text, created_at)
  values
    (v_tractor, 'tractorist', 'downtime', 1.5, null, now() - interval '3 hours'),
    (v_tractor, 'tractorist', 'refuel', 180, null, now() - interval '2 hours'),
    (v_tractor, 'tractorist', 'work_done', null, 'Вспашка 12 га, поле Заречное.', now() - interval '1 hour'),
    (v_tech, 'technologist', 'treatment', null, 'Обработка поля Северное, гербицид сплошного действия.', now() - interval '5 hours'),
    (v_tech, 'technologist', 'humidity', 16.2, null, now() - interval '4 hours'),
    (v_tech, 'technologist', 'temperature', 18, null, now() - interval '4 hours'),
    (v_store, 'storekeeper', 'chamber_temperature', 4, null, now() - interval '6 hours'),
    (v_store, 'storekeeper', 'chamber_humidity', 72, null, now() - interval '6 hours'),
    (v_store, 'storekeeper', 'loss', 120, null, now() - interval '5 hours'),
    (v_store, 'storekeeper', 'loss_reason', null, 'Подмокание у ворот камеры номер 1.', now() - interval '5 hours'),
    (v_logist, 'logistic', 'route', null, 'Склад - элеватор Петропавловск - склад.', now() - interval '7 hours'),
    (v_logist, 'logistic', 'delivery_status', null, 'Первая машина разгружена, вторая в пути.', now() - interval '2 hours'),
    (v_logist, 'logistic', 'mileage', 340, null, now() - interval '1 hour');

  -- 6. Сообщения в общем чате команды
  select id into v_team_room from public.rooms where type = 'team' limit 1;

  if v_team_room is not null then
    insert into public.messages (room_id, author_id, text, created_at)
    values
      (v_team_room, v_farmer, 'Добрый день. Сегодня обрабатываем поле Северное, смотрим влажность и подтверждаем маршрут на элеватор.', now() - interval '8 hours'),
      (v_team_room, v_tractor, 'Принял, топливо заправил, начал работу по полю Заречное.', now() - interval '6 hours'),
      (v_team_room, v_tech, 'Влажность зерна 16.2 процента, это выше нормы. Подсушим перед закладкой.', now() - interval '4 hours'),
      (v_team_room, v_store, 'По камере номер 1 потери 120 кг, причина подмокание у ворот.', now() - interval '2 hours'),
      (v_team_room, v_logist, 'Маршрут согласован, вторая машина в пути.', now() - interval '1 hour');
  end if;

  -- 7. Сообщения в групповом чате
  select id into v_group_room from public.rooms where type = 'group' and group_id = v_group limit 1;

  if v_group_room is not null then
    insert into public.messages (room_id, author_id, text, created_at)
    values
      (v_group_room, v_farmer, 'Бригада, задача на день в приложении. Отмечайте выполнение.', now() - interval '7 hours'),
      (v_group_room, v_tractor, 'Понял, к вечеру отмечу.', now() - interval '5 hours');
  end if;

  raise notice 'Демо-данные AltynFarmHub загружены.';
end $$;
