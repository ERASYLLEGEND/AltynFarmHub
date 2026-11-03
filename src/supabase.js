import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Клиент создаётся только при наличии реальных значений в .env.
// Ключ Gemini и service_role во фронтенд не попадают никогда.
export const isConfigured = Boolean(
  url &&
    anonKey &&
    /^https?:\/\//.test(url) &&
    !url.includes('your-project-ref') &&
    !anonKey.includes('your-anon-public-key')
);

export const supabase = isConfigured
  ? createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      realtime: { params: { eventsPerSecond: 5 } },
    })
  : null;

export const supabaseUrl = url || '';

// Человекочитаемые сообщения об ошибках Supabase.
export function describeError(error) {
  if (!error) return 'Неизвестная ошибка.';
  const msg = (error.message || String(error)).toLowerCase();
  if (msg.includes('invalid login credentials')) return 'Неверный email или пароль.';
  if (msg.includes('email not confirmed')) return 'Email не подтверждён. Проверьте почту.';
  if (msg.includes('user already registered')) return 'Пользователь с таким email уже зарегистрирован.';
  if (msg.includes('password should be at least')) return 'Пароль слишком короткий (минимум 6 символов).';
  if (msg.includes('rate limit') || msg.includes('too many requests'))
    return 'Слишком много запросов. Подождите немного и повторите.';
  if (msg.includes('row-level security') || msg.includes('violates row-level security'))
    return 'Недостаточно прав для этой операции.';
  if (msg.includes('failed to fetch') || msg.includes('networkerror'))
    return 'Нет связи с сервером. Проверьте интернет и повторите.';
  if (msg.includes('duplicate key')) return 'Такая запись уже существует.';
  return error.message || 'Не удалось выполнить операцию.';
}
