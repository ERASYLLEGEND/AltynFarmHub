import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useAuth, roleLabel } from '../hooks/useAuth';
import { useOnline } from '../hooks/useOnline';
import { useInstallPrompt } from '../hooks/useInstallPrompt';
import { useToast } from '../hooks/useToast';
import { flushQueue, queueSize } from '../lib/offlineQueue';
import { listNotifications, markNotificationsRead, type NotificationRow } from '../lib/api';
import { fmtDateTime } from '../lib/format';
import type { Role } from '../lib/types';

type IconName = 'home' | 'map' | 'check' | 'box' | 'truck' | 'book' | 'spark' | 'users' | 'bell' | 'sun' | 'moon' | 'install' | 'logout';

const ALL: Role[] = ['farmer', 'technologist', 'tractorist', 'storekeeper', 'logistic'];

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  roles: Role[];
}

const NAV: NavItem[] = [
  { to: '/', label: 'Главная', icon: 'home', roles: ALL },
  { to: '/fields', label: 'Поля', icon: 'map', roles: ALL },
  { to: '/tasks', label: 'Задачи', icon: 'check', roles: ALL },
  { to: '/inventory', label: 'Склад', icon: 'box', roles: ['farmer', 'storekeeper'] },
  { to: '/machines', label: 'Техника', icon: 'truck', roles: ['farmer', 'logistic', 'technologist', 'tractorist'] },
  { to: '/journal', label: 'Журнал', icon: 'book', roles: ALL },
  { to: '/assistant', label: 'ИИ', icon: 'spark', roles: ALL },
  { to: '/users', label: 'Команда', icon: 'users', roles: ['farmer'] }
];

export function AppLayout() {
  const { profile, signOut } = useAuth();
  const online = useOnline();
  const { show } = useToast();
  const { canInstall, promptInstall } = useInstallPrompt();
  const navigate = useNavigate();

  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [pending, setPending] = useState(0);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);

  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker
  } = useRegisterSW();

  const role = profile?.role ?? 'farmer';

  // Тема: храним выбор пользователя, по умолчанию светлая.
  useEffect(() => {
    const saved = (localStorage.getItem('af-theme') as 'light' | 'dark' | null) ?? 'light';
    setTheme(saved);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('af-theme', theme);
  }, [theme]);

  const refreshPending = useCallback(async () => {
    setPending(await queueSize());
  }, []);

  useEffect(() => {
    void refreshPending();
  }, [refreshPending]);

  // Автосинхронизация очереди при появлении сети.
  useEffect(() => {
    if (!online) return;
    let cancelled = false;
    (async () => {
      const n = await queueSize();
      if (n === 0 || cancelled) return;
      const { done } = await flushQueue();
      if (cancelled) return;
      await refreshPending();
      if (done > 0) show(`Синхронизировано изменений: ${done}`, 'success');
    })();
    return () => {
      cancelled = true;
    };
  }, [online, refreshPending, show]);

  // Уведомления.
  const loadNotifications = useCallback(async () => {
    try {
      setNotifications(await listNotifications());
    } catch {
      /* офлайн - показываем кэш прошлого раза */
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    const timer = window.setInterval(() => void loadNotifications(), 60000);
    return () => window.clearInterval(timer);
  }, [loadNotifications]);

  const unread = notifications.filter((n) => !n.read).length;

  const openNotifications = async () => {
    setShowNotifications((v) => !v);
    const ids = notifications.filter((n) => !n.read).map((n) => n.id);
    if (ids.length > 0) {
      try {
        await markNotificationsRead(ids);
      } catch {
        /* не критично */
      }
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const items = NAV.filter((item) => item.roles.includes(role));

  return (
    <div className="min-h-full">
      <header
        className="sticky top-0 z-[1100] border-b"
        style={{
          background: 'var(--surface)',
          borderColor: 'var(--border)',
          paddingTop: 'env(safe-area-inset-top)',
          paddingLeft: 'env(safe-area-inset-left)',
          paddingRight: 'env(safe-area-inset-right)'
        }}
      >
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-3 py-2">
          <img src="/icons/icon-192.png" alt="" width={32} height={32} className="shrink-0 rounded" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold leading-tight">AltynFarmHub</p>
            <p className="muted truncate text-xs">
              {profile?.name ?? 'Гость'} · {roleLabel(profile)}
            </p>
          </div>

          {!online ? (
            <span className="badge badge--danger shrink-0">Офлайн{pending > 0 ? ` · ${pending}` : ''}</span>
          ) : pending > 0 ? (
            <span className="badge badge--gold shrink-0">Отправить: {pending}</span>
          ) : null}

          {canInstall ? (
            <button
              className="btn btn--ghost btn--sm shrink-0"
              onClick={() => void promptInstall()}
              title="Установить приложение"
              type="button"
            >
              <Icon name="install" />
            </button>
          ) : null}

          <button
            className="btn btn--ghost btn--sm relative shrink-0"
            onClick={() => void openNotifications()}
            aria-label="Уведомления"
            type="button"
          >
            <Icon name="bell" />
            {unread > 0 ? (
              <span className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-[#d4a23a] px-1 text-[11px] font-bold text-[#2a1d00]">
                {unread > 9 ? '9+' : unread}
              </span>
            ) : null}
          </button>

          <button
            className="btn btn--ghost btn--sm shrink-0"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label="Сменить тему"
            type="button"
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
        </div>

        {showNotifications ? (
          <div className="mx-auto max-w-5xl px-3 pb-3">
            <div className="card max-h-72 overflow-y-auto p-3">
              {notifications.length === 0 ? (
                <p className="muted text-sm">Уведомлений пока нет.</p>
              ) : (
                <ul className="space-y-2">
                  {notifications.map((n) => (
                    <li key={n.id} className="border-b pb-2 last:border-0 last:pb-0" style={{ borderColor: 'var(--border)' }}>
                      <p className="text-sm">{n.text}</p>
                      <p className="muted text-xs">{fmtDateTime(n.created_at)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </header>

      {(needRefresh || offlineReady) ? (
        <div className="border-b" style={{ background: '#f6e9c8', borderColor: 'var(--border)' }}>
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-3 py-2 text-sm text-[#6b4a0b]">
            <span className="flex-1">
              {needRefresh ? 'Доступна новая версия приложения.' : 'Приложение готово к работе офлайн.'}
            </span>
            {needRefresh ? (
              <button className="btn btn--sm btn--primary" onClick={() => void updateServiceWorker(true)} type="button">
                Обновить
              </button>
            ) : null}
            <button
              className="btn btn--sm btn--ghost"
              onClick={() => {
                setOfflineReady(false);
                setNeedRefresh(false);
              }}
              type="button"
            >
              Скрыть
            </button>
          </div>
        </div>
      ) : null}

      <div className="app-content mx-auto flex max-w-5xl gap-4 px-3 pb-24 pt-4 md:pb-6">
        <aside className="hidden w-56 shrink-0 md:block">
          <nav className="card sticky top-20 space-y-1 p-2">
            {items.map((item) => (
              <SideLink key={item.to} item={item} />
            ))}
            <button
              className="btn btn--ghost mt-1 w-full justify-start"
              onClick={() => void handleSignOut()}
              type="button"
            >
              <Icon name="logout" /> Выйти
            </button>
          </nav>
        </aside>

        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>

      <nav
        className="app-bottomnav fixed inset-x-0 bottom-0 z-[1100] border-t md:hidden"
        style={{
          background: 'var(--surface)',
          borderColor: 'var(--border)',
          paddingBottom: 'env(safe-area-inset-bottom)',
          paddingLeft: 'env(safe-area-inset-left)',
          paddingRight: 'env(safe-area-inset-right)'
        }}
      >
        <div className="flex overflow-x-auto">
          {items.map((item) => (
            <BottomLink key={item.to} item={item} />
          ))}
        </div>
      </nav>
    </div>
  );
}

function SideLink({ item }: { item: NavItem }) {
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      className={({ isActive }) =>
        `flex items-center gap-3 rounded px-3 py-2 text-sm font-medium ${isActive ? 'text-white' : ''}`
      }
      style={({ isActive }) => (isActive ? { background: '#1e5a3c' } : undefined)}
    >
      <Icon name={item.icon} />
      {item.label}
    </NavLink>
  );
}

function BottomLink({ item }: { item: NavItem }) {
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      className="flex min-w-[72px] flex-1 flex-col items-center gap-1 px-2 py-2 text-[11px] font-medium"
      style={({ isActive }) => ({ color: isActive ? '#1e5a3c' : 'var(--muted)' })}
    >
      <Icon name={item.icon} />
      <span className="truncate">{item.label}</span>
    </NavLink>
  );
}

function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, ReactNode> = {
    home: <path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z" />,
    map: <path d="M9 4l6 2 6-2v15l-6 2-6-2-6 2V6zM9 4v15M15 6v15" />,
    check: <path d="M4 12l5 5 11-11" />,
    box: <path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10" />,
    truck: <path d="M3 6h11v9H3zM14 9h4l3 3v3h-7zM6.5 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17.5 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z" />,
    book: <path d="M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM17 20V7" />,
    spark: <path d="M12 3v4M12 17v4M5 12H3M21 12h-2M6 6l1.5 1.5M16.5 16.5L18 18M18 6l-1.5 1.5M7.5 16.5L6 18M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" />,
    users: <path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a5 5 0 0 1 10 0M13 20a5 5 0 0 1 8-4" />,
    bell: <path d="M6 10a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6M10 20a2 2 0 0 0 4 0" />,
    sun: <path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19" />,
    moon: <path d="M20 14a8 8 0 1 1-10-10 7 7 0 0 0 10 10z" />,
    install: <path d="M12 3v11M8 10l4 4 4-4M4 20h16" />,
    logout: <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11" />
  };
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
