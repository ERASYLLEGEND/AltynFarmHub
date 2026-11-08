import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { hasSupabaseEnv } from '../lib/supabase';
import { ROLE_LABELS, ROLES, type Role } from '../lib/types';
import { Field } from '../components/ui';

const DEMO = [
  { email: 'farmer@altynfarm.demo', role: 'Фермер' },
  { email: 'tech@altynfarm.demo', role: 'Технолог' },
  { email: 'tractor@altynfarm.demo', role: 'Тракторист' },
  { email: 'store@altynfarm.demo', role: 'Кладовщик' }
];

export function Login() {
  const { signIn, signUp } = useAuth();
  const { show } = useToast();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('farmer');
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'in') {
        await signIn(email.trim(), password);
        show('Вы вошли в систему', 'success');
        navigate('/', { replace: true });
      } else {
        if (!terms) {
          setError('Нужно согласие с условиями использования и политикой конфиденциальности.');
          return;
        }
        const { needsConfirm } = await signUp({ name: name.trim(), email: email.trim(), password, role });
        if (needsConfirm) {
          show('Проверьте почту и подтвердите email.', 'info');
        } else {
          show('Аккаунт создан', 'success');
          navigate('/', { replace: true });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось выполнить вход.');
    } finally {
      setBusy(false);
    }
  };

  const quickFill = (demoEmail: string) => {
    setMode('in');
    setEmail(demoEmail);
    setPassword('demo1234');
  };

  return (
    <div
      className="flex min-h-[100dvh] items-center justify-center px-4"
      style={{
        paddingTop: 'calc(2rem + env(safe-area-inset-top))',
        paddingBottom: 'calc(2rem + env(safe-area-inset-bottom))',
        paddingLeft: 'calc(1rem + env(safe-area-inset-left))',
        paddingRight: 'calc(1rem + env(safe-area-inset-right))'
      }}
    >
      <div className="card w-full max-w-md p-5">
        <div className="mb-5 flex items-center gap-3">
          <img src="/icons/icon-192.png" alt="" width={44} height={44} className="rounded" />
          <div>
            <h1 className="text-lg font-semibold">AltynFarmHub</h1>
            <p className="muted text-sm">Рабочий кабинет хозяйства</p>
          </div>
        </div>

        {!hasSupabaseEnv ? (
          <p className="badge badge--danger mb-4 block">
            Не заданы VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY. Скопируйте .env.example в .env.
          </p>
        ) : null}

        <div className="mb-4 flex gap-2">
          <button
            className={`btn flex-1 ${mode === 'in' ? 'btn--primary' : 'btn--ghost'}`}
            onClick={() => setMode('in')}
            type="button"
          >
            Вход
          </button>
          <button
            className={`btn flex-1 ${mode === 'up' ? 'btn--primary' : 'btn--ghost'}`}
            onClick={() => setMode('up')}
            type="button"
          >
            Регистрация
          </button>
        </div>

        <form className="space-y-3" onSubmit={submit}>
          {mode === 'up' ? (
            <Field label="Имя и фамилия">
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
            </Field>
          ) : null}

          <Field label="Email">
            <input
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </Field>

          <Field label="Пароль">
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
              minLength={6}
              required
            />
          </Field>

          {mode === 'up' ? (
            <>
              <Field label="Роль в команде">
                <select className="select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </Field>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5"
                  checked={terms}
                  onChange={(e) => setTerms(e.target.checked)}
                />
                <span>Согласен с условиями использования и политикой конфиденциальности.</span>
              </label>
            </>
          ) : null}

          {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}

          <button className="btn btn--primary w-full" type="submit" disabled={busy || !hasSupabaseEnv}>
            {busy ? 'Подождите...' : mode === 'in' ? 'Войти' : 'Создать аккаунт'}
          </button>
        </form>

        {mode === 'in' ? (
          <div className="mt-5 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
            <p className="muted mb-2 text-xs">
              Демо-доступ (пароль demo1234):
            </p>
            <div className="flex flex-wrap gap-2">
              {DEMO.map((d) => (
                <button
                  key={d.email}
                  className="btn btn--ghost btn--sm"
                  onClick={() => quickFill(d.email)}
                  type="button"
                >
                  {d.role}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
