import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useLoad } from '../hooks/useLoad';
import { Card, PageHeader, Spinner, Badge, Empty } from '../components/ui';
import { listFields, listTasks, listInventory, listMachines, listTrips } from '../lib/api';
import { fmtDate, fmtNumber, isOverdue } from '../lib/format';
import {
  CROP_LABELS,
  MACHINE_STATUS_LABELS,
  TASK_STATUS_LABELS,
  TRIP_STATUS_LABELS
} from '../lib/types';
import type { TaskStatus } from '../lib/types';

interface Bundle {
  fields: Awaited<ReturnType<typeof listFields>>;
  tasks: Awaited<ReturnType<typeof listTasks>>;
  inventory: Awaited<ReturnType<typeof listInventory>>;
  machines: Awaited<ReturnType<typeof listMachines>>;
  trips: Awaited<ReturnType<typeof listTrips>>;
}

export function Dashboard() {
  const { profile, userId } = useAuth();
  const { data, loading, error } = useLoad<Bundle>(async () => {
    const [fields, tasks, inventory, machines, trips] = await Promise.all([
      listFields(),
      listTasks(),
      listInventory(),
      listMachines(),
      listTrips()
    ]);
    return { fields, tasks, inventory, machines, trips };
  });

  if (loading) return <Spinner label="Загрузка сводки..." />;
  if (error || !data) {
    return (
      <Card>
        <p className="text-sm font-medium text-red-700">{error ?? 'Нет данных.'}</p>
        <p className="muted mt-1 text-sm">Проверьте связь и настройки Supabase.</p>
      </Card>
    );
  }

  const role = profile?.role ?? 'farmer';
  const myTasks = data.tasks.filter((t) => t.assignee_id === userId);
  const openTasks = data.tasks.filter((t) => t.status !== 'done');
  const lowStock = data.inventory.filter((i) => i.quantity <= i.min_quantity);
  const areaHa = data.fields.reduce((sum, f) => sum + (f.area_ha ?? 0), 0);
  const activeMachines = data.machines.filter((m) => m.status === 'working');
  const upcomingTrips = data.trips.filter((t) => t.status !== 'done').slice(0, 5);

  const statusCount = (status: TaskStatus): number => data.tasks.filter((t) => t.status === status).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Здравствуйте, ${profile?.name?.split(' ')[0] ?? 'коллега'}`}
        subtitle={ROLE_HINT[role]}
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat title="Поля" value={String(data.fields.length)} hint={`${fmtNumber(areaHa, 1)} га`} />
        <Stat title="Активные задачи" value={String(openTasks.length)} hint={`Готово: ${statusCount('done')}`} />
        {role === 'farmer' || role === 'storekeeper' ? (
          <Stat
            title="Низкий остаток"
            value={String(lowStock.length)}
            hint={lowStock.length > 0 ? 'Требует внимания' : 'Всё в норме'}
            danger={lowStock.length > 0}
          />
        ) : (
          <Stat title="Задачи в работе" value={String(statusCount('in_progress'))} />
        )}
        {role === 'farmer' || role === 'logistic' ? (
          <Stat title="Техника в работе" value={String(activeMachines.length)} hint={`Всего: ${data.machines.length}`} />
        ) : (
          <Stat title="Мои задачи" value={String(myTasks.length)} />
        )}
      </div>

      {(role === 'tractorist') && (
        <Card>
          <SectionTitle title="Мои задачи" to="/tasks" linkLabel="Все задачи" />
          {myTasks.length === 0 ? (
            <Empty title="Задач нет" hint="Как только технолог назначит работу, она появится здесь." />
          ) : (
            <ul className="space-y-2">
              {myTasks.map((t) => (
                <TaskRow key={t.id} task={t} />
              ))}
            </ul>
          )}
        </Card>
      )}

      {role === 'storekeeper' && (
        <Card>
          <SectionTitle title="Склад на контроле" to="/inventory" linkLabel="Открыть склад" />
          {lowStock.length === 0 ? (
            <p className="muted text-sm">Все позиции выше минимального уровня.</p>
          ) : (
            <ul className="space-y-2">
              {lowStock.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2">
                  <span className="text-sm">{i.name}</span>
                  <Badge kind="danger">
                    {fmtNumber(i.quantity, 2)} {i.unit}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {(role === 'logistic') && (
        <Card>
          <SectionTitle title="Рейсы" to="/machines" linkLabel="Техника и рейсы" />
          {upcomingTrips.length === 0 ? (
            <p className="muted text-sm">Запланированных рейсов нет.</p>
          ) : (
            <ul className="space-y-2">
              {upcomingTrips.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm">{t.cargo ?? 'Без груза'}</p>
                    <p className="muted truncate text-xs">
                      {t.from_place ?? '—'} → {t.to_place ?? '—'} · {fmtDate(t.planned_at)}
                    </p>
                  </div>
                  <Badge kind="gold">{TRIP_STATUS_LABELS[t.status]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {role !== 'tractorist' && (
        <Card>
          <SectionTitle title="Ближайшие задачи" to="/tasks" linkLabel="Все задачи" />
          {openTasks.length === 0 ? (
            <p className="muted text-sm">Открытых задач нет.</p>
          ) : (
            <ul className="space-y-2">
              {openTasks.slice(0, 5).map((t) => (
                <TaskRow key={t.id} task={t} />
              ))}
            </ul>
          )}
        </Card>
      )}

      <Card>
        <SectionTitle title="Поля и культуры" to="/fields" linkLabel="Карта полей" />
        {data.fields.length === 0 ? (
          <p className="muted text-sm">Поля ещё не добавлены.</p>
        ) : (
          <ul className="space-y-2">
            {data.fields.slice(0, 5).map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-2">
                <span className="text-sm">{f.name}</span>
                <span className="muted text-xs">
                  {CROP_LABELS[f.crop] ?? f.crop} · {fmtNumber(f.area_ha, 1)} га
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {data.machines.length > 0 ? (
        <Card>
          <SectionTitle title="Техника" to="/machines" linkLabel="Подробнее" />
          <ul className="space-y-2">
            {data.machines.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2">
                <span className="text-sm">
                  {m.name} {m.plate ? <span className="muted text-xs">· {m.plate}</span> : null}
                </span>
                <Badge kind={m.status === 'working' ? 'green' : m.status === 'repair' ? 'danger' : 'muted'}>
                  {MACHINE_STATUS_LABELS[m.status]}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

const ROLE_HINT: Record<string, string> = {
  farmer: 'Обзор всего хозяйства: поля, задачи, склад и техника.',
  technologist: 'Планирование работ, культур и норм внесения.',
  tractorist: 'Ваши задачи на день. Отмечайте выполнение прямо в поле.',
  storekeeper: 'Движение склада: семена, удобрения, ГСМ и запчасти.',
  logistic: 'Техника, рейсы и график вывоза урожая.'
};

function Stat({ title, value, hint, danger }: { title: string; value: string; hint?: string; danger?: boolean }) {
  return (
    <div className="card p-3">
      <p className="muted text-xs">{title}</p>
      <p className={`text-2xl font-semibold ${danger ? 'text-red-700' : ''}`}>{value}</p>
      {hint ? <p className="muted truncate text-xs">{hint}</p> : null}
    </div>
  );
}

function SectionTitle({ title, to, linkLabel }: { title: string; to: string; linkLabel: string }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="font-semibold">{title}</h2>
      <Link className="text-sm font-medium" style={{ color: '#1e5a3c' }} to={to}>
        {linkLabel}
      </Link>
    </div>
  );
}

function TaskRow({ task }: { task: Bundle['tasks'][number] }) {
  return (
    <li className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <p className="truncate text-sm">{task.title}</p>
        <p className="muted text-xs">
          {task.field?.name ? `${task.field.name} · ` : ''}
          срок: {fmtDate(task.due_date)}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <Badge kind={task.status === 'done' ? 'green' : task.status === 'in_progress' ? 'gold' : 'muted'}>
          {TASK_STATUS_LABELS[task.status]}
        </Badge>
        {isOverdue(task.due_date, task.status) ? <span className="text-xs text-red-700">Просрочено</span> : null}
      </div>
    </li>
  );
}
