import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useLoad } from '../hooks/useLoad';
import { useToast } from '../hooks/useToast';
import { Card, Empty, PageHeader, Spinner } from '../components/ui';
import { listProfiles, updateProfileRole } from '../lib/api';
import { ROLE_LABELS, ROLES, type Profile, type Role } from '../lib/types';

export function Users() {
  const { profile } = useAuth();
  const { show } = useToast();
  const { data, loading, error, reload } = useLoad(listProfiles);
  const [busyId, setBusyId] = useState<string | null>(null);

  const profiles = (data ?? []).filter((p): p is Profile => Boolean(p));

  const changeRole = async (user: Profile, role: Role) => {
    if (user.id === profile?.id) {
      show('Свою роль менять нельзя', 'error');
      return;
    }
    setBusyId(user.id);
    try {
      await updateProfileRole(user.id, role);
      show(`Роль обновлена: ${user.name}`, 'success');
      reload();
    } catch (err) {
      show(err instanceof Error ? err.message : 'Не удалось изменить роль', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Команда" subtitle="Управление ролями сотрудников хозяйства" />

      {loading ? <Spinner label="Загрузка команды..." /> : null}
      {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}

      {!loading && profiles.length === 0 ? (
        <Empty title="Сотрудников нет" hint="Пригласите коллег зарегистрироваться в приложении." />
      ) : (
        <div className="space-y-2">
          {profiles.map((user) => (
            <Card key={user.id}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {user.name}
                    {user.id === profile?.id ? <span className="muted text-xs"> · вы</span> : null}
                  </p>
                  <p className="muted text-xs">{ROLE_LABELS[user.role]}</p>
                </div>
                <select
                  className="select w-auto"
                  value={user.role}
                  disabled={busyId === user.id || user.id === profile?.id}
                  onChange={(e) => void changeRole(user, e.target.value as Role)}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>
            </Card>
          ))}
        </div>
      )}

      <p className="muted text-xs">
        Роли определяют доступ к модулям: фермер видит всё, технолог планирует работы, тракторист выполняет задачи,
        кладовщик ведёт склад, логист отвечает за технику и рейсы.
      </p>
    </div>
  );
}
