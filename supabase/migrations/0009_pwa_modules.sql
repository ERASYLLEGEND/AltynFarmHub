-- AltynFarmHub PWA - миграция 0009: модули кабинета
-- Склад, техника, рейсы, журнал событий + расширение задач.
--
-- Миграция АДДИТИВНАЯ: применяется к существующему проекту tarzvzcoqlodauwatfdp,
-- где уже есть profiles, tasks, fields/teams (мigrations 0001-0008).
-- Ничего не удаляет и не пересоздаёт; только добавляет колонки, таблицы и политики.

-- ============================================================
-- 1. Помощник проверки роли (SECURITY DEFINER, без рекурсии в RLS)
-- ============================================================
create or replace function public.has_role(roles text[])
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    (select p.role = any(roles) or p.is_admin from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

-- ============================================================
-- 2. Задачи: статусы, привязка к полю, фото исполнителя
-- ============================================================
alter table public.tasks add column if not exists status text not null default 'new';
alter table public.tasks add column if not exists field_id uuid references public.fields (id) on delete set null;
alter table public.tasks add column if not exists photo_path text;
alter table public.tasks add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tasks_status_check') then
    alter table public.tasks
      add constraint tasks_status_check check (status in ('new', 'in_progress', 'done'));
  end if;
end $$;

create index if not exists tasks_status_idx on public.tasks (status);
create index if not exists tasks_field_idx on public.tasks (field_id);

-- Разовые задачи (уже выполненные) получают корректный статус.
update public.tasks set status = 'done' where done and status <> 'done';

-- Флаг done и статус всегда синхронны: статус - источник правды при явной смене.
create or replace function public.sync_task_status()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    new.done := (new.status = 'done');
  else
    if new.done and new.status <> 'done' then
      new.status := 'done';
    elsif not new.done and new.status = 'done' then
      new.status := 'new';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists on_task_sync_status on public.tasks;
create trigger on_task_sync_status
  before insert or update on public.tasks
  for each row execute function public.sync_task_status();

-- RLS: фермер и администратор видят и правят всё; технолог планирует работы.
drop policy if exists tasks_farmer_all on public.tasks;
create policy tasks_farmer_all on public.tasks
  for all using (public.has_role(array['farmer'])) with check (public.has_role(array['farmer']));

drop policy if exists tasks_tech_insert on public.tasks;
create policy tasks_tech_insert on public.tasks
  for insert with check (public.has_role(array['technologist']) and created_by = auth.uid());

drop policy if exists tasks_tech_update on public.tasks;
create policy tasks_tech_update on public.tasks
  for update using (public.has_role(array['technologist']))
  with check (public.has_role(array['technologist']));

-- ============================================================
-- 3. Склад: номенклатура и движение
-- ============================================================
create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'other'
    check (category in ('seeds', 'fertilizer', 'fuel', 'spare', 'other')),
  unit text not null default 'кг',
  quantity numeric(14, 3) not null default 0,
  min_quantity numeric(14, 3) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists inventory_items_category_idx on public.inventory_items (category);

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.inventory_items (id) on delete cascade,
  kind text not null check (kind in ('in', 'out')),
  quantity numeric(14, 3) not null check (quantity > 0),
  note text,
  task_id uuid references public.tasks (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists inventory_movements_item_idx on public.inventory_movements (item_id, created_at desc);

alter table public.inventory_items enable row level security;
alter table public.inventory_movements enable row level security;

-- Остатки видят все работники; ведёт склад кладовщик (и фермер/администратор).
drop policy if exists inventory_select on public.inventory_items;
create policy inventory_select on public.inventory_items
  for select using (auth.uid() is not null);

drop policy if exists inventory_write on public.inventory_items;
create policy inventory_write on public.inventory_items
  for all using (public.has_role(array['storekeeper']))
  with check (public.has_role(array['storekeeper']));

drop policy if exists inventory_movements_select on public.inventory_movements;
create policy inventory_movements_select on public.inventory_movements
  for select using (auth.uid() is not null);

drop policy if exists inventory_movements_insert on public.inventory_movements;
create policy inventory_movements_insert on public.inventory_movements
  for insert with check (
    public.has_role(array['storekeeper']) and (created_by = auth.uid() or created_by is null)
  );

drop policy if exists inventory_movements_delete on public.inventory_movements;
create policy inventory_movements_delete on public.inventory_movements
  for delete using (public.has_role(array['storekeeper']));

-- Движение меняет остаток и, при уходе ниже минимума, уведомляет склад и фермера.
create or replace function public.apply_inventory_movement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.inventory_items%rowtype;
begin
  update public.inventory_items
     set quantity = quantity + case when new.kind = 'in' then new.quantity else -new.quantity end,
         updated_at = now()
   where id = new.item_id
  returning * into v_item;

  if v_item.id is not null and v_item.quantity <= v_item.min_quantity then
    insert into public.notifications (user_id, key, data, text, dedupe_key)
    select p.id,
           'notif.low_stock',
           jsonb_build_object('name', v_item.name, 'qty', v_item.quantity, 'unit', v_item.unit),
           'Низкий остаток: ' || v_item.name,
           'stock-' || v_item.id::text || '-' || to_char(now(), 'YYYYMMDD') || '-' || p.id::text
    from public.profiles p
    where p.role in ('farmer', 'storekeeper') or p.is_admin
    on conflict (dedupe_key) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists on_inventory_movement on public.inventory_movements;
create trigger on_inventory_movement
  after insert on public.inventory_movements
  for each row execute function public.apply_inventory_movement();

-- ============================================================
-- 4. Техника
-- ============================================================
create table if not exists public.machines (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'tractor'
    check (kind in ('tractor', 'combine', 'truck', 'trailer', 'other')),
  plate text,
  status text not null default 'idle' check (status in ('idle', 'working', 'repair')),
  note text,
  created_at timestamptz not null default now()
);

alter table public.machines enable row level security;

drop policy if exists machines_select on public.machines;
create policy machines_select on public.machines
  for select using (auth.uid() is not null);

drop policy if exists machines_write on public.machines;
create policy machines_write on public.machines
  for all using (public.has_role(array['logistic']))
  with check (public.has_role(array['logistic']));

-- ============================================================
-- 5. Рейсы
-- ============================================================
create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  machine_id uuid references public.machines (id) on delete set null,
  driver_id uuid references public.profiles (id) on delete set null,
  task_id uuid references public.tasks (id) on delete set null,
  cargo text,
  from_place text,
  to_place text,
  planned_at timestamptz,
  status text not null default 'planned' check (status in ('planned', 'in_progress', 'done')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists trips_planned_idx on public.trips (planned_at);
create index if not exists trips_driver_idx on public.trips (driver_id);

alter table public.trips enable row level security;

drop policy if exists trips_select on public.trips;
create policy trips_select on public.trips
  for select using (auth.uid() is not null);

drop policy if exists trips_write on public.trips;
create policy trips_write on public.trips
  for all using (public.has_role(array['logistic']))
  with check (public.has_role(array['logistic']));

-- Исполнитель (водитель) может менять статус своего рейса.
drop policy if exists trips_driver_update on public.trips;
create policy trips_driver_update on public.trips
  for update using (driver_id = auth.uid()) with check (driver_id = auth.uid());

-- ============================================================
-- 6. Журнал событий по полю / задаче
-- ============================================================
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  field_id uuid references public.fields (id) on delete cascade,
  task_id uuid references public.tasks (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  type text not null default 'note',
  text text,
  created_at timestamptz not null default now()
);

create index if not exists events_field_idx on public.events (field_id, created_at desc);
create index if not exists events_task_idx on public.events (task_id, created_at desc);

alter table public.events enable row level security;

drop policy if exists events_select on public.events;
create policy events_select on public.events
  for select using (auth.uid() is not null);

drop policy if exists events_insert on public.events;
create policy events_insert on public.events
  for insert with check (actor_id = auth.uid());

drop policy if exists events_delete on public.events;
create policy events_delete on public.events
  for delete using (actor_id = auth.uid() or public.has_role(array['farmer']));

-- ============================================================
-- 7. Приватный бакет для фото к задачам
-- ============================================================
insert into storage.buckets (id, name, public)
values ('task-photos', 'task-photos', false)
on conflict (id) do nothing;

drop policy if exists task_photos_select on storage.objects;
create policy task_photos_select on storage.objects
  for select to authenticated using (bucket_id = 'task-photos');

drop policy if exists task_photos_insert on storage.objects;
create policy task_photos_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'task-photos');

drop policy if exists task_photos_delete on storage.objects;
create policy task_photos_delete on storage.objects
  for delete to authenticated using (bucket_id = 'task-photos');

-- ============================================================
-- 8. Realtime для живых списков (задачи, уведомления). Ошибки не критичны.
-- ============================================================
do $$
begin
  begin
    alter publication supabase_realtime add table public.inventory_items;
  exception when others then raise notice 'inventory_items: %', sqlerrm;
  end;
  begin
    alter publication supabase_realtime add table public.trips;
  exception when others then raise notice 'trips: %', sqlerrm;
  end;
end $$;
