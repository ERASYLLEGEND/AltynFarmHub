// Supabase Edge Function: delete-account
// Удаляет аккаунт пользователя вместе со всеми данными.
// service_role key выдаётся Supabase автоматически в окружение функции и не покидает сервер.
//
// @ts-nocheck - файл выполняется в среде Deno (Edge Functions), поэтому встроенный
// TS-сервер редактора не знает глобального Deno и импортов jsr:. Проверка кода -
// задача среды выполнения Deno, а не TypeScript-редактора.
// deno-lint-ignore-file no-explicit-any

import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Метод не поддерживается. Используйте POST.' }, 405);
  }

  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return json({ error: 'Требуется вход в систему.' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json({ error: 'Не настроено окружение Supabase.' }, 500);
  }

  // Кто именно запрашивает удаление.
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user) {
    return json({ error: 'Сессия недействительна. Войдите заново.' }, 401);
  }

  const callerId = userData.user.id;

  // Тело запроса: { userId } - какой аккаунт удаляем. Без тела удаляется сам заявитель.
  // Удалять чужой аккаунт разрешено только администратору.
  let body: any = {};
  try {
    body = await req.json();
  } catch (_) {
    body = {};
  }

  let userId = callerId;
  if (body && typeof body.userId === 'string' && body.userId && body.userId !== callerId) {
    const { data: me } = await userClient.from('profiles').select('is_admin').eq('id', callerId).maybeSingle();
    if (!me || me.is_admin !== true) {
      return json({ error: 'Недостаточно прав для удаления этого аккаунта.' }, 403);
    }
    userId = body.userId;
  }

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  // 1. Данные в таблицах. Часть связей удаляется каскадом, но часть
  //    использует ON DELETE SET NULL, поэтому чистим явно.
  const cleanup: Array<[string, string]> = [
    ['notifications', 'user_id'],
    ['messages', 'author_id'],
    ['room_members', 'user_id'],
    ['journal_entries', 'author_id'],
    ['group_members', 'user_id'],
    ['tasks', 'created_by'],
  ];

  for (const [table, column] of cleanup) {
    const { error } = await admin.from(table).delete().eq(column, userId);
    if (error) {
      console.error(`cleanup ${table} failed`, error.message);
      return json({ error: `Не удалось удалить данные (${table}). Попробуйте позже.` }, 500);
    }
  }

  // 2. Профиль. Удаление профиля каскадом убирает созданные пользователем группы и их данные.
  const { error: profileError } = await admin.from('profiles').delete().eq('id', userId);
  if (profileError) {
    console.error('cleanup profiles failed', profileError.message);
    return json({ error: 'Не удалось удалить профиль. Попробуйте позже.' }, 500);
  }

  // 3. Сам пользователь в auth.
  const { error: authError } = await admin.auth.admin.deleteUser(userId);
  if (authError) {
    console.error('delete auth user failed', authError.message);
    return json({ error: 'Профиль удалён, но учётная запись не удалена. Обратитесь к администратору.' }, 500);
  }

  return json({ ok: true });
});
