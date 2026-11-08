import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { Spinner } from './components/ui';
import { useAuth } from './hooks/useAuth';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Fields } from './pages/Fields';
import { Tasks } from './pages/Tasks';
import { Inventory } from './pages/Inventory';
import { Machines } from './pages/Machines';
import { Journal } from './pages/Journal';
import { Assistant } from './pages/Assistant';
import { Users } from './pages/Users';
import type { Role } from './lib/types';

function Protected() {
  const { loading, userId } = useAuth();
  if (loading) return <Spinner label="Проверяем сессию..." />;
  if (!userId) return <Navigate to="/login" replace />;
  return <AppLayout />;
}

function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { profile } = useAuth();
  if (profile && !roles.includes(profile.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function App() {
  const { loading, userId, profile } = useAuth();

  // id пользователя нужен помощнику для кэша ответов.
  useEffect(() => {
    if (userId) localStorage.setItem('af-uid', userId);
    else localStorage.removeItem('af-uid');
  }, [userId]);

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={loading ? <Spinner label="Загрузка..." /> : userId ? <Navigate to="/" replace /> : <Login />}
        />
        <Route element={<Protected />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/fields" element={<Fields />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route
            path="/inventory"
            element={
              <RequireRole roles={['farmer', 'storekeeper']}>
                <Inventory />
              </RequireRole>
            }
          />
          <Route
            path="/machines"
            element={
              <RequireRole roles={['farmer', 'logistic', 'technologist', 'tractorist']}>
                <Machines />
              </RequireRole>
            }
          />
          <Route path="/journal" element={<Journal />} />
          <Route path="/assistant" element={<Assistant />} />
          <Route
            path="/users"
            element={
              <RequireRole roles={['farmer']}>
                <Users />
              </RequireRole>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to={profile ? '/' : '/login'} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
