import { createClient } from '@supabase/supabase-js';

// Публичные значения: anon-ключ безопасен для фронтенда, доступ ограничен RLS.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '';
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';

export const hasSupabaseEnv = Boolean(url && anonKey);

// Секретный ключ Gemini здесь отсутствует: он живёт только в секретах Edge Function.
export const supabase = createClient(url || 'https://placeholder.supabase.co', anonKey || 'public-anon-key', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});
