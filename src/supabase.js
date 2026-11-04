import { createClient } from '@supabase/supabase-js';
import { t } from './i18n.js';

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
  if (!error) return t('error.unknown');
  const msg = (error.message || String(error)).toLowerCase();
  if (msg.includes('invalid login credentials')) return t('error.invalid_credentials');
  if (msg.includes('email not confirmed')) return t('error.email_not_confirmed');
  if (msg.includes('user already registered')) return t('error.user_exists');
  if (msg.includes('password should be at least')) return t('error.password_short');
  if (msg.includes('rate limit') || msg.includes('too many requests')) return t('error.rate_limit');
  if (msg.includes('row-level security') || msg.includes('violates row-level security')) return t('error.forbidden');
  if (msg.includes('failed to fetch') || msg.includes('networkerror')) return t('error.network');
  if (msg.includes('duplicate key')) return t('error.duplicate');
  return error.message || t('error.generic');
}
