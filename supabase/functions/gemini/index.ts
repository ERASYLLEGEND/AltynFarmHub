// Supabase Edge Function: gemini
// ИИ-помощник по агро. Роль пользователя подставляется в системный промпт.
// GEMINI_API_KEY хранится только в секретах Supabase: supabase secrets set GEMINI_API_KEY=...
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

const ROLE_LABELS: Record<string, string> = {
  tractorist: 'тракторист',
  technologist: 'технолог',
  storekeeper: 'кладовщик',
  farmer: 'фермер (руководитель)',
  logistic: 'логист',
};

const ROLE_LABELS_KK: Record<string, string> = {
  tractorist: 'тракторшы',
  technologist: 'технолог',
  storekeeper: 'қоймашы',
  farmer: 'фермер (жетекші)',
  logistic: 'логист',
};

const MAX_MESSAGES = 20;
const MAX_CHARS = 4000;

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

  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) {
    return json({ error: 'На сервере не настроен ключ GEMINI_API_KEY. Добавьте секрет в Supabase.' }, 500);
  }

  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return json({ error: 'Требуется вход в систему.' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !anonKey) {
    return json({ error: 'Не настроено окружение Supabase.' }, 500);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });

  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user) {
    return json({ error: 'Сессия недействительна. Войдите заново.' }, 401);
  }

  let role = 'farmer';
  let name = '';
  const { data: profile } = await userClient
    .from('profiles')
    .select('name, role')
    .eq('id', userData.user.id)
    .maybeSingle();
  if (profile) {
    role = profile.role || role;
    name = profile.name || '';
  }

  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'Некорректный JSON в запросе.' }, 400);
  }

  const incoming = Array.isArray(payload?.messages) ? payload.messages : [];
  if (incoming.length === 0) {
    return json({ error: 'Пустой запрос: нужен хотя бы один вопрос.' }, 400);
  }

  const trimmed = incoming.slice(-MAX_MESSAGES).map((m: any) => {
    const text = String(m?.text ?? m?.content ?? '').slice(0, MAX_CHARS);
    const role = m?.role === 'assistant' || m?.role === 'model' ? 'model' : 'user';
    return { role, text: text.trim() };
  }).filter((m: any) => m.text.length > 0);

  if (trimmed.length === 0) {
    return json({ error: 'Пустой вопрос. Напишите текстом, чем помочь.' }, 400);
  }

  // Язык интерфейса, на котором пользователь ждёт ответ (ru по умолчанию).
  const lang = payload?.lang === 'kk' ? 'kk' : 'ru';

  const roleLabel = (lang === 'kk' ? ROLE_LABELS_KK : ROLE_LABELS)[role] || role;
  const systemInstruction = [
    'Ты агрономический помощник сервиса AltynFarmHub для фермерских команд Северо-Казахстанской области.',
    `Пользователь: ${name || 'без имени'}, его роль в команде: ${roleLabel}.`,
    lang === 'kk' ? 'Отвечай на казахском языке (кириллица), по делу и коротко.' : 'Отвечай на русском языке, по делу и коротко.',
    `Учитывай специфику роли (${roleLabel}) в примерах и рекомендациях.`,
    'Ты не заменяешь ветеринара и агронома: при рисках для здоровья людей, животных или урожая советуй обратиться к специалисту.',
    'Если данных не хватает, задай уточняющий вопрос вместо догадок.',
    'Не выдумывай точные цены, номера препаратов и нормы, если пользователь их не указал.',
  ].join(' ');

  const contents = trimmed.map((m: any) => ({
    role: m.role,
    parts: [{ text: m.text }],
  }));

  const model = Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents,
        // thinkingBudget: 0 - модель 3.x по умолчанию тратит до 700+ токенов на
        // размышления и при лимите 1024 может вернуть пустой ответ.
        generationConfig: {
          temperature: 0.6,
          maxOutputTokens: 2048,
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
    });
  } catch (_e) {
    return json({ error: 'Нет связи с сервисом ИИ. Проверьте интернет и повторите попытку.' }, 503);
  }

  if (!response.ok) {
    const errBody = await response.text();
    console.error('Gemini error', response.status, errBody);

    if (response.status === 429) {
      return json({ error: 'Исчерпан лимит запросов к ИИ. Подождите минуту и попробуйте снова.' }, 429);
    }
    if (response.status === 400 || response.status === 403) {
      return json({ error: 'Ключ ИИ отклонён сервисом. Проверьте GEMINI_API_KEY в секретах Supabase.' }, 502);
    }
    if (response.status === 404) {
      return json({ error: `Модель ${model} недоступна. Укажите другую в секрете GEMINI_MODEL.` }, 502);
    }
    if (response.status >= 500) {
      return json({ error: 'Сервис ИИ временно недоступен. Попробуйте позже.' }, 503);
    }
    return json({ error: 'Не удалось получить ответ от ИИ. Попробуйте переформулировать вопрос.' }, 502);
  }

  const data = await response.json();
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  const reply = parts.map((p: any) => p?.text ?? '').join('').trim();

  if (!reply) {
    const reason = candidate?.finishReason || 'неизвестная причина';
    return json({ error: `ИИ вернул пустой ответ (${reason}). Попробуйте другой вопрос.` }, 502);
  }

  return json({ reply, role, model });
});
