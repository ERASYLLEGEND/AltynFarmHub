import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useLoad } from '../hooks/useLoad';
import { useOnline } from '../hooks/useOnline';
import { useToast } from '../hooks/useToast';
import { Badge, Card, Empty, Field as FieldRow, Modal, PageHeader, Spinner } from '../components/ui';
import {
  createMachine,
  createTrip,
  listMachines,
  listProfiles,
  listTasks,
  listTrips,
  setTripStatus,
  updateMachine
} from '../lib/api';
import { fmtDate, fmtDateTime } from '../lib/format';
import {
  MACHINE_KIND_LABELS,
  MACHINE_STATUS_LABELS,
  TRIP_STATUS_LABELS,
  type Machine,
  type MachineKind,
  type MachineStatus,
  type Trip,
  type TripStatus
} from '../lib/types';

const TRIP_ORDER: TripStatus[] = ['planned', 'in_progress', 'done'];

export function Machines() {
  const { profile, userId } = useAuth();
  const online = useOnline();
  const { show } = useToast();
  const { data, loading, error, reload } = useLoad(async () => {
    const [machines, trips, profiles, tasks] = await Promise.all([
      listMachines(),
      listTrips(),
      listProfiles(),
      listTasks()
    ]);
    return { machines, trips, profiles, tasks };
  });

  const canManage = profile?.role === 'farmer' || profile?.role === 'logistic';

  const [creatingMachine, setCreatingMachine] = useState(false);
  const [creatingTrip, setCreatingTrip] = useState(false);
  const [editingMachine, setEditingMachine] = useState<Machine | null>(null);

  const machines = data?.machines ?? [];
  const trips = data?.trips ?? [];

  const changeTripStatus = async (trip: Trip, status: TripStatus) => {
    try {
      await setTripStatus(trip.id, status);
      show(online ? 'Статус рейса обновлён' : 'Сохранено локально, отправим при появлении сети', online ? 'success' : 'info');
      reload();
    } catch (err) {
      show(err instanceof Error ? err.message : 'Не удалось изменить рейс', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Техника и рейсы"
        subtitle={online ? 'Состояние машин и график вывоза урожая' : 'Офлайн: статусы сохранятся в очередь'}
        action={
          canManage ? (
            <div className="flex gap-2">
              <button className="btn btn--ghost btn--sm" onClick={() => setCreatingMachine(true)} type="button">
                Добавить технику
              </button>
              <button className="btn btn--primary btn--sm" onClick={() => setCreatingTrip(true)} type="button">
                Новый рейс
              </button>
            </div>
          ) : undefined
        }
      />

      {loading ? <Spinner label="Загрузка техники..." /> : null}
      {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}

      <Card>
        <h2 className="mb-3 font-semibold">Техника</h2>
        {machines.length === 0 ? (
          <p className="muted text-sm">Техника не добавлена.</p>
        ) : (
          <ul className="space-y-2">
            {machines.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {m.name} {m.plate ? <span className="muted text-xs">· {m.plate}</span> : null}
                  </p>
                  <p className="muted text-xs">{MACHINE_KIND_LABELS[m.kind]}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge kind={m.status === 'working' ? 'green' : m.status === 'repair' ? 'danger' : 'muted'}>
                    {MACHINE_STATUS_LABELS[m.status]}
                  </Badge>
                  {canManage ? (
                    <button className="btn btn--ghost btn--sm" onClick={() => setEditingMachine(m)} type="button">
                      Изменить
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">Рейсы</h2>
        {trips.length === 0 ? (
          <Empty title="Рейсов нет" hint="Запланируйте вывоз урожая со склада." />
        ) : (
          <ul className="space-y-3">
            {trips.map((t) => {
              const isDriver = t.driver_id === userId;
              return (
                <li key={t.id} className="border-b pb-3 last:border-0 last:pb-0" style={{ borderColor: 'var(--border)' }}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{t.cargo ?? 'Без груза'}</p>
                      <p className="muted text-xs">
                        {t.from_place ?? '—'} → {t.to_place ?? '—'}
                      </p>
                      <p className="muted text-xs">
                        {t.machine?.name ?? 'Без машины'}
                        {t.driver?.name ? ` · ${t.driver.name}` : ''} · {fmtDateTime(t.planned_at)}
                      </p>
                    </div>
                    <Badge kind={t.status === 'done' ? 'green' : t.status === 'in_progress' ? 'gold' : 'muted'}>
                      {TRIP_STATUS_LABELS[t.status]}
                    </Badge>
                  </div>
                  {canManage || isDriver ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {TRIP_ORDER.map((s) => (
                        <button
                          key={s}
                          className={`btn btn--sm ${t.status === s ? 'btn--primary' : 'btn--ghost'}`}
                          onClick={() => void changeTripStatus(t, s)}
                          type="button"
                        >
                          {TRIP_STATUS_LABELS[s]}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {creatingMachine ? (
        <MachineModal
          onClose={() => setCreatingMachine(false)}
          onDone={() => {
            setCreatingMachine(false);
            reload();
            show('Техника добавлена', 'success');
          }}
          onError={(msg) => show(msg, 'error')}
        />
      ) : null}

      {editingMachine ? (
        <MachineModal
          machine={editingMachine}
          onClose={() => setEditingMachine(null)}
          onDone={() => {
            setEditingMachine(null);
            reload();
            show('Изменения сохранены', 'success');
          }}
          onError={(msg) => show(msg, 'error')}
        />
      ) : null}

      {creatingTrip ? (
        <TripModal
          machines={machines}
          drivers={data?.profiles ?? []}
          tasks={data?.tasks ?? []}
          userId={profile?.id ?? null}
          onClose={() => setCreatingTrip(false)}
          onDone={() => {
            setCreatingTrip(false);
            reload();
            show('Рейс создан', 'success');
          }}
          onError={(msg) => show(msg, 'error')}
        />
      ) : null}
    </div>
  );
}

function MachineModal({
  machine,
  onClose,
  onDone,
  onError
}: {
  machine?: Machine;
  onClose: () => void;
  onDone: () => void;
  onError: (message: string) => void;
}) {
  const [name, setName] = useState(machine?.name ?? '');
  const [kind, setKind] = useState<MachineKind>(machine?.kind ?? 'tractor');
  const [plate, setPlate] = useState(machine?.plate ?? '');
  const [status, setStatus] = useState<MachineStatus>(machine?.status ?? 'idle');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const payload = { name: name.trim(), kind, plate: plate.trim() || null, status };
      if (machine) await updateMachine(machine.id, payload);
      else await createMachine(payload);
      onDone();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Не удалось сохранить');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title={machine ? 'Изменить технику' : 'Новая техника'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--primary" onClick={() => void save()} disabled={saving || !name.trim()} type="button">
            {saving ? 'Сохранение...' : 'Сохранить'}
          </button>
          <button className="btn btn--ghost" onClick={onClose} type="button">
            Отмена
          </button>
        </>
      }
    >
      <FieldRow label="Название">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </FieldRow>
      <FieldRow label="Тип">
        <select className="select" value={kind} onChange={(e) => setKind(e.target.value as MachineKind)}>
          {Object.entries(MACHINE_KIND_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </FieldRow>
      <FieldRow label="Госномер">
        <input className="input" value={plate} onChange={(e) => setPlate(e.target.value)} />
      </FieldRow>
      <FieldRow label="Статус">
        <select className="select" value={status} onChange={(e) => setStatus(e.target.value as MachineStatus)}>
          {Object.entries(MACHINE_STATUS_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </FieldRow>
    </Modal>
  );
}

function TripModal({
  machines,
  drivers,
  tasks,
  userId,
  onClose,
  onDone,
  onError
}: {
  machines: Machine[];
  drivers: { id: string; name: string }[];
  tasks: { id: string; title: string }[];
  userId: string | null;
  onClose: () => void;
  onDone: () => void;
  onError: (message: string) => void;
}) {
  const [machineId, setMachineId] = useState(machines[0]?.id ?? '');
  const [driverId, setDriverId] = useState('');
  const [taskId, setTaskId] = useState('');
  const [cargo, setCargo] = useState('');
  const [fromPlace, setFromPlace] = useState('');
  const [toPlace, setToPlace] = useState('');
  const [plannedAt, setPlannedAt] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!userId) return;
    setSaving(true);
    try {
      await createTrip({
        machine_id: machineId || null,
        driver_id: driverId || null,
        task_id: taskId || null,
        cargo: cargo.trim() || null,
        from_place: fromPlace.trim() || null,
        to_place: toPlace.trim() || null,
        planned_at: plannedAt ? new Date(plannedAt).toISOString() : null,
        status: 'planned',
        created_by: userId
      });
      onDone();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Не удалось создать рейс');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title="Новый рейс"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--primary" onClick={() => void save()} disabled={saving} type="button">
            {saving ? 'Сохранение...' : 'Создать'}
          </button>
          <button className="btn btn--ghost" onClick={onClose} type="button">
            Отмена
          </button>
        </>
      }
    >
      <FieldRow label="Машина">
        <select className="select" value={machineId} onChange={(e) => setMachineId(e.target.value)}>
          <option value="">Без машины</option>
          {machines.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </FieldRow>
      <FieldRow label="Водитель">
        <select className="select" value={driverId} onChange={(e) => setDriverId(e.target.value)}>
          <option value="">Не назначен</option>
          {drivers.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </FieldRow>
      <FieldRow label="Задача">
        <select className="select" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
          <option value="">Без привязки</option>
          {tasks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
      </FieldRow>
      <FieldRow label="Груз">
        <input className="input" value={cargo} onChange={(e) => setCargo(e.target.value)} />
      </FieldRow>
      <FieldRow label="Откуда">
        <input className="input" value={fromPlace} onChange={(e) => setFromPlace(e.target.value)} />
      </FieldRow>
      <FieldRow label="Куда">
        <input className="input" value={toPlace} onChange={(e) => setToPlace(e.target.value)} />
      </FieldRow>
      <FieldRow label="Плановое время" hint={plannedAt ? fmtDate(plannedAt) : undefined}>
        <input className="input" type="datetime-local" value={plannedAt} onChange={(e) => setPlannedAt(e.target.value)} />
      </FieldRow>
    </Modal>
  );
}
