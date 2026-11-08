// Supabase Edge Function: ai-assistant
// ИИ-помощник PWA AltynFarmHub на Gemini.
//
// Ключ GEMINI_API_KEY хранится ТОЛЬКО в секретах Supabase и на клиент не попадает:
//   supabase secrets set GEMINI_API_KEY=... --project-ref tarzvzcoqlodauwatfdp
//
// Функция принимает короткий снимок данных хозяйства (fields/tasks/inventory/trips)
// и возвращает совет или сводку за день. Лимиты бесплатного ключа обрабатываются
// понятными сообщениями, клиент показывает кнопку «Повторить».
//
// @ts-nocheck - среда Deno (Edge Functions); редактор не знает глобального Deno.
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

const MAX_PROMPT_CHARS = 6000;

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

  // Режим: "advice" - совет по данным, "summary" - сводка за день.
  const mode = payload?.mode === 'summary' ? 'summary' : 'advice';
  const context = typeof payload?.context === 'string' ? payload.context.slice(0, MAX_PROMPT_CHARS) : '';
  const question = typeof payload?.question === 'string' ? payload.question.trim().slice(0, 1000) : '';

  if (mode === 'advice' && !question) {
    return json({ error: 'Напишите вопрос, чем помочь.' }, 400);
  }

  const roleLabel = ROLE_LABELS[role] || role;
  const instruction = [
    'Ты агрономический помощник сервиса AltynFarmHub для фермерских команд Северного Казахстана.',
    `Пользователь: ${name || 'без имени'}, роль в команде: ${roleLabel}.`,
    'Отвечай на русском языке, по делу и коротко (до 6 предложений).',
    'Опирайся только на приведённые данные хозяйства, не выдумывай цены и нормы.',
    'Если данных не хватает, задай уточняющий вопрос.',
    'При рисках для людей, животных или урожая советуй обратиться к специалисту.',
    mode === 'summary'
      ? 'Сформируй сводку за день: 3-5 коротких пунктов по задачам, складу и технике.'
      : 'Дай практический совет по вопросу пользователя.',
  ].join(' ');

  const userText = [
    context ? `Данные хозяйства:\n${context}` : 'Данные хозяйства: нет.',
    question ? `Вопрос: ${question}` : 'Задача: сделай сводку за день.',
  ].join('\n\n');

  const model = Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: instruction }] },
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig: {
          temperature: 0.5,
          maxOutputTokens: 1024,
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
    });
  } catch {
    return json({ error: 'Нет связи с сервисом ИИ. Проверьте интернет и повторите попытку.' }, 503);
  }

  if (!response.ok) {
    const errBody = await response.text();
    console.error('Gemini error', response.status, errBody);

    if (response.status === 429) {
      return json({ error: 'Исчерпан лимит запросов к ИИ. Подождите минуту и нажмите «Повторить».' }, 429);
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
  const parts = data?.candidates?.[0]?.content?.parts ?? [];
  const reply = parts.map((p: any) => p?.text ?? '').join('').trim();

  if (!reply) {
    const reason = data?.candidates?.[0]?.finishReason || 'неизвестная причина';
    return json({ error: `ИИ вернул пустой ответ (${reason}). Попробуйте другой вопрос.` }, 502);
  }

  return json({ reply, role, model });
});
