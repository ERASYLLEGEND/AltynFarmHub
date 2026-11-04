-- AltynFarmHub - миграция 0007: история чатов ИИ-помощника.
-- Разговор пользователя с ИИ сохраняется в базе: список чатов + сообщения.
-- Все таблицы под RLS: каждый видит только свои чаты, администратор - все.

-- ============================================================
-- 1. Таблицы
-- ============================================================

-- Чат с ИИ. Принадлежит одному пользователю.
create table if not exists public.ai_chats (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null default 'Новый чат',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Сообщения чата: role = 'user' (вопрос) или 'model' (ответ ИИ).
create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.ai_chats (id) on delete cascade,
  role text not null check (role in ('user', 'model')),
  text text not null check (length(btrim(text)) > 0),
  created_at timestamptz not null default now()
);

-- ============================================================
-- 2. Индексы
-- ============================================================
create index if not exists ai_chats_owner_idx on public.ai_chats (owner_id, updated_at desc);
create index if not exists ai_messages_chat_idx on public.ai_messages (chat_id, created_at);

-- ============================================================
-- 3. Вспомогательная функция (SECURITY DEFINER, чтобы не было рекурсии в RLS)
-- ============================================================
create or replace function public.owns_ai_chat(cid uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.ai_chats
    where id = cid and (owner_id = auth.uid() or public.is_admin())
  );
$$;

-- ============================================================
-- 4. RLS
-- ============================================================
alter table public.ai_chats enable row level security;
alter table public.ai_messages enable row level security;

drop policy if exists ai_chats_owner on public.ai_chats;
create policy ai_chats_owner on public.ai_chats
  for all using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());

drop policy if exists ai_messages_access on public.ai_messages;
create policy ai_messages_access on public.ai_messages
  for all using (public.owns_ai_chat(chat_id))
  with check (public.owns_ai_chat(chat_id));

-- ============================================================
-- 5. Триггер: новое сообщение обновляет время последней активности чата
-- ============================================================
create or replace function public.handle_ai_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.ai_chats set updated_at = now() where id = new.chat_id;
  return new;
end;
$$;

drop trigger if exists on_ai_message on public.ai_messages;
create trigger on_ai_message
  after insert on public.ai_messages
  for each row execute function public.handle_ai_message();
