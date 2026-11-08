import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { getProfile } from '../lib/api';
import { ROLE_LABELS, type Profile, type Role } from '../lib/types';

interface SignUpParams {
  name: string;
  email: string;
  password: string;
  role: Role;
}

interface AuthValue {
  loading: boolean;
  userId: string | null;
  profile: Profile | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (params: SignUpParams) => Promise<{ needsConfirm: boolean }>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  const loadProfile = useCallback(async (id: string | null) => {
    if (!id) {
      setProfile(null);
      return;
    }
    try {
      const data = await getProfile(id);
      setProfile(data);
    } catch {
      // Офлайн: профиль берём из кэша, если есть.
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      const id = data.session?.user.id ?? null;
      setUserId(id);
      await loadProfile(id);
      if (active) setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, session) => {
      const id = session?.user.id ?? null;
      setUserId(id);
      await loadProfile(id);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(translateAuthError(error.message));
  }, []);

  const signUp = useCallback(async ({ name, email, password, role }: SignUpParams) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { name, role, terms_accepted: true }
      }
    });
    if (error) throw new Error(translateAuthError(error.message));
    return { needsConfirm: !data.session };
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setUserId(null);
  }, []);

  const refresh = useCallback(async () => {
    await loadProfile(userId);
  }, [loadProfile, userId]);

  const value = useMemo<AuthValue>(
    () => ({ loading, userId, profile, signIn, signUp, signOut, refresh }),
    [loading, userId, profile, signIn, signUp, signOut, refresh]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth вне AuthProvider');
  return ctx;
}

export function roleLabel(profile: Profile | null): string {
  if (!profile) return '';
  if (profile.is_admin) return 'Администратор';
  return ROLE_LABELS[profile.role] ?? profile.role;
}

function translateAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login')) return 'Неверный email или пароль.';
  if (m.includes('email not confirmed')) return 'Подтвердите email по ссылке из письма.';
  if (m.includes('already registered')) return 'Пользователь с таким email уже зарегистрирован.';
  if (m.includes('password')) return 'Пароль слишком слабый (минимум 6 символов).';
  if (m.includes('failed to fetch')) return 'Нет связи с сервером. Проверьте интернет.';
  return message;
}
