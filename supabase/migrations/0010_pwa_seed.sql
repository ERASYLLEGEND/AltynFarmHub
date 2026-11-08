-- AltynFarmHub PWA - миграция 0010: демо-данные для жюри
-- 3 поля, 5 задач, техника, склад с движением, рейсы и события.
-- Идемпотентна: повторный запуск не создаёт дублей.
-- Требует демо-профили из миграции 0003 (farmer@altynfarm.demo и др.).
-- Если профилей ролей нет, миграция просто выходит с уведомлением.

do $$
declare
  v_farmer uuid;
  v_tractor uuid;
  v_tech uuid;
  v_store uuid;
  v_logist uuid;
  f_north uuid;
  f_river uuid;
  f_meadow uuid;
  m_tractor uuid;
  m_combine uuid;
  m_truck uuid;
  it_seeds uuid;
  it_fert uuid;
  it_fuel uuid;
begin
  select id into v_farmer  from public.profiles where role = 'farmer'       order by created_at limit 1;
  select id into v_tractor from public.profiles where role = 'tractorist'   order by created_at limit 1;
  select id into v_tech    from public.profiles where role = 'technologist' order by created_at limit 1;
  select id into v_store   from public.profiles where role = 'storekeeper'  order by created_at limit 1;
  select id into v_logist  from public.profiles where role = 'logistic'     order by created_at limit 1;

  if v_farmer is null then
    raise notice 'Демо-профили не найдены. Сначала примените миграцию 0003 (или зарегистрируйте пользователей).';
    return;
  end if;

  -- -------------------- Поля --------------------
  insert into public.fields (name, crop, color, area_ha, geometry, created_by)
  select 'Поле Северное', 'wheat', '#1e5a3c', 96.40,
         '{"type":"Polygon","coordinates":[[[69.150,54.870],[69.180,54.870],[69.180,54.890],[69.150,54.890],[69.150,54.870]]]}'::jsonb,
         v_farmer
  where not exists (select 1 from public.fields where name = 'Поле Северное')
  returning id into f_north;

  if f_north is null then
    select id into f_north from public.fields where name = 'Поле Северное' limit 1;
  end if;

  insert into public.fields (name, crop, color, area_ha, geometry, created_by)
  select 'Поле Заречное', 'barley', '#b98a2c', 74.10,
         '{"type":"Polygon","coordinates":[[[69.200,54.860],[69.230,54.860],[69.230,54.880],[69.200,54.880],[69.200,54.860]]]}'::jsonb,
         v_farmer
  where not exists (select 1 from public.fields where name = 'Поле Заречное')
  returning id into f_river;

  if f_river is null then
    select id into f_river from public.fields where name = 'Поле Заречное' limit 1;
  end if;

  insert into public.fields (name, crop, color, area_ha, geometry, created_by)
  select 'Поле Луговое', 'sunflower', '#8a5a0b', 122.80,
         '{"type":"Polygon","coordinates":[[[69.120,54.900],[69.150,54.900],[69.150,54.920],[69.120,54.920],[69.120,54.900]]]}'::jsonb,
         v_farmer
  where not exists (select 1 from public.fields where name = 'Поле Луговое')
  returning id into f_meadow;

  if f_meadow is null then
    select id into f_meadow from public.fields where name = 'Поле Луговое' limit 1;
  end if;

  -- -------------------- Задачи --------------------
  if not exists (select 1 from public.tasks where title = 'Опрыскивание поля Северное') then
    insert into public.tasks (title, description, due_date, assignee_id, status, field_id, created_by)
    values
      ('Опрыскивание поля Северное', 'Гербицид сплошного действия, норма по техкарте.', current_date, v_tractor, 'in_progress', f_north, v_tech),
      ('Посев поля Заречное', 'Ячмень, норма высева 190 кг на га.', current_date + 2, v_tractor, 'new', f_river, v_tech),
      ('Проверить влажность зерна', 'Замер по трём точкам склада номер 2.', current_date, v_tech, 'new', null, v_farmer),
      ('Заправить МТЗ-82', 'До полного бака, списать литры со склада.', current_date, v_tractor, 'new', null, v_farmer),
      ('Подготовить технику к сезону', 'Проверить ремни, фильтры и давление в шинах.', current_date + 5, v_tractor, 'done', null, v_farmer)
    ;
  end if;

  -- -------------------- Техника --------------------
  insert into public.machines (name, kind, plate, status)
  select 'МТЗ-82', 'tractor', '1234 AB 05', 'working'
  where not exists (select 1 from public.machines where name = 'МТЗ-82')
  returning id into m_tractor;
  if m_tractor is null then select id into m_tractor from public.machines where name = 'МТЗ-82' limit 1; end if;

  insert into public.machines (name, kind, plate, status)
  select 'Комбайн КЗС-9', 'combine', '5678 CD 05', 'idle'
  where not exists (select 1 from public.machines where name = 'Комбайн КЗС-9')
  returning id into m_combine;
  if m_combine is null then select id into m_combine from public.machines where name = 'Комбайн КЗС-9' limit 1; end if;

  insert into public.machines (name, kind, plate, status)
  select 'КамАЗ 5320', 'truck', '9012 EF 05', 'repair'
  where not exists (select 1 from public.machines where name = 'КамАЗ 5320')
  returning id into m_truck;
  if m_truck is null then select id into m_truck from public.machines where name = 'КамАЗ 5320' limit 1; end if;

  -- -------------------- Склад --------------------
  insert into public.inventory_items (name, category, unit, quantity, min_quantity)
  select 'Семена пшеницы', 'seeds', 'кг', 12000, 3000
  where not exists (select 1 from public.inventory_items where name = 'Семена пшеницы')
  returning id into it_seeds;
  if it_seeds is null then select id into it_seeds from public.inventory_items where name = 'Семена пшеницы' limit 1; end if;

  insert into public.inventory_items (name, category, unit, quantity, min_quantity)
  select 'Аммиачная селитра', 'fertilizer', 'кг', 4200, 1500
  where not exists (select 1 from public.inventory_items where name = 'Аммиачная селитра')
  returning id into it_fert;
  if it_fert is null then select id into it_fert from public.inventory_items where name = 'Аммиачная селитра' limit 1; end if;

  insert into public.inventory_items (name, category, unit, quantity, min_quantity)
  select 'Дизельное топливо', 'fuel', 'л', 900, 1500
  where not exists (select 1 from public.inventory_items where name = 'Дизельное топливо')
  returning id into it_fuel;
  if it_fuel is null then select id into it_fuel from public.inventory_items where name = 'Дизельное топливо' limit 1; end if;

  insert into public.inventory_items (name, category, unit, quantity, min_quantity)
  select 'Масло моторное', 'spare', 'л', 60, 40
  where not exists (select 1 from public.inventory_items where name = 'Масло моторное');

  insert into public.inventory_items (name, category, unit, quantity, min_quantity)
  select 'Фильтр масляный', 'spare', 'шт', 12, 5
  where not exists (select 1 from public.inventory_items where name = 'Фильтр масляный');

  insert into public.inventory_items (name, category, unit, quantity, min_quantity)
  select 'Гербицид', 'other', 'л', 300, 100
  where not exists (select 1 from public.inventory_items where name = 'Гербицид');

  -- Движение по складу (изменяет остатки через триггер).
  if not exists (select 1 from public.inventory_movements) then
    insert into public.inventory_movements (item_id, kind, quantity, note, created_by)
    values
      (it_seeds, 'in', 12000, 'Приход семян под посевную', v_store),
      (it_fert,  'in', 5000,  'Приход удобрений', v_store),
      (it_fuel,  'in', 4000,  'Заправка склада ГСМ', v_store),
      (it_fuel,  'out', 3100, 'Выдано на обработку поля Северное', v_store);
  end if;

  -- -------------------- Рейсы --------------------
  if not exists (select 1 from public.trips) then
    insert into public.trips (machine_id, driver_id, cargo, from_place, to_place, planned_at, status, created_by)
    values
      (m_truck, v_logist, 'Пшеница, 20 т', 'Склад', 'Элеватор Петропавловск', now() + interval '6 hours', 'planned', v_logist),
      (m_tractor, v_tractor, 'ГСМ, 800 л', 'Склад', 'Поле Северное', now() + interval '1 day', 'planned', v_logist);
  end if;

  -- -------------------- Журнал событий --------------------
  if not exists (select 1 from public.events) then
    insert into public.events (field_id, actor_id, type, text)
    values
      (f_north, v_tech, 'treatment', 'Начата обработка поля Северное, гербицид сплошного действия.'),
      (f_river, v_tech, 'plan', 'Подготовлен план посева ячменя, норма 190 кг на га.'),
      (f_meadow, v_farmer, 'note', 'Поле Луговое под подсолнечник, требуется проверка дренажа.');
  end if;

  raise notice 'Демо-данные PWA AltynFarmHub загружены.';
end $$;
