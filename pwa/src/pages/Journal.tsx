import { useMemo, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useLoad } from '../hooks/useLoad';
import { useOnline } from '../hooks/useOnline';
import { useToast } from '../hooks/useToast';
import { Badge, Card, Empty, Field as FieldRow, Modal, PageHeader, Spinner } from '../components/ui';
import { addEvent, deleteEvent, listEvents, listFields, listTasks } from '../lib/api';
import { fmtDateTime } from '../lib/format';
import type { FarmEvent } from '../lib/types';

const EVENT_LABELS: Record<string, string> = {
  note: 'Заметка',
  treatment: 'Обработка',
  plan: 'План',
  sowing: 'Посев',
  harvest: 'Уборка'
};

export function Journal() {
  const { profile } = useAuth();
  const online = useOnline();
  const { show } = useToast();
  const { data, loading, error, reload } = useLoad(async () => {
    const [events, fields, tasks] = await Promise.all([listEvents(), listFields(), listTasks()]);
    return { events, fields, tasks };
  });

  const [fieldFilter, setFieldFilter] = useState('');
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<FarmEvent | null>(null);

  const events = data?.events ?? [];
  const fields = data?.fields ?? [];

  const visible = useMemo(
    () => (fieldFilter ? events.filter((e) => e.field_id === fieldFilter) : events),
    [events, fieldFilter]
  );

  const removeEvent = async () => {
    if (!confirmDelete) return;
    try {
      await deleteEvent(confirmDelete.id);
      show('Запись удалена', 'success');
      setConfirmDelete(null);
      reload();
    } catch (err) {
      show(err instanceof Error ? err.message : 'Не удалось удалить запись', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Журнал событий"
        subtitle="История работ по полям и задачам"
        action={
          <button className="btn btn--primary btn--sm" onClick={() => setCreating(true)} type="button">
            Добавить запись
          </button>
        }
      />

      <div className="flex flex-wrap gap-2">
        <button className={`btn btn--sm ${fieldFilter === '' ? 'btn--primary' : 'btn--ghost'}`} onClick={() => setFieldFilter('')} type="button">
          Все поля
        </button>
        {fields.map((f) => (
          <button
            key={f.id}
            className={`btn btn--sm ${fieldFilter === f.id ? 'btn--primary' : 'btn--ghost'}`}
            onClick={() => setFieldFilter(f.id)}
            type="button"
          >
            {f.name}
          </button>
        ))}
      </div>

      {loading ? <Spinner label="Загрузка журнала..." /> : null}
      {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}

      {!loading && visible.length === 0 ? (
        <Empty title="Записей нет" hint="Добавьте первую заметку по полю или задаче." />
      ) : (
        <div className="space-y-2">
          {visible.map((event) => (
            <Card key={event.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <Badge kind="gold">{EVENT_LABELS[event.type] ?? event.type}</Badge>
                    {event.field?.name ? <span className="muted text-xs">{event.field.name}</span> : null}
                  </div>
                  <p className="text-sm">{event.text}</p>
                  <p className="muted mt-1 text-xs">
                    {event.actor?.name ?? 'Система'} · {fmtDateTime(event.created_at)}
                  </p>
                </div>
                {profile?.id === event.actor_id || profile?.role === 'farmer' ? (
                  <button className="btn btn--ghost btn--sm shrink-0" onClick={() => setConfirmDelete(event)} type="button">
                    Удалить
                  </button>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}

      {creating ? (
        <NewEventModal
          fields={fields}
          tasks={data?.tasks ?? []}
          userId={profile?.id ?? null}
          online={online}
          onClose={() => setCreating(false)}
          onDone={(message) => {
            setCreating(false);
            reload();
            show(message, online ? 'success' : 'info');
          }}
          onError={(msg) => show(msg, 'error')}
        />
      ) : null}

      <Modal
        open={Boolean(confirmDelete)}
        title="Удалить запись?"
        onClose={() => setConfirmDelete(null)}
        footer={
          <>
            <button className="btn btn--primary" onClick={() => void removeEvent()} type="button">
              Удалить
            </button>
            <button className="btn btn--ghost" onClick={() => setConfirmDelete(null)} type="button">
              Отмена
            </button>
          </>
        }
      >
        <p className="text-sm">Запись журнала будет удалена без возможности восстановления.</p>
      </Modal>
    </div>
  );
}

function NewEventModal({
  fields,
  tasks,
  userId,
  online,
  onClose,
  onDone,
  onError
}: {
  fields: { id: string; name: string }[];
  tasks: { id: string; title: string; field_id: string | null }[];
  userId: string | null;
  online: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [fieldId, setFieldId] = useState('');
  const [taskId, setTaskId] = useState('');
  const [type, setType] = useState('note');
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!userId || !text.trim()) return;
    setSaving(true);
    try {
      await addEvent({
        field_id: fieldId || null,
        task_id: taskId || null,
        actor_id: userId,
        type,
        text: text.trim()
      });
      onDone(online ? 'Запись добавлена' : 'Запись сохранена, отправим при появлении сети');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Не удалось добавить запись');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title="Новая запись"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--primary" onClick={() => void save()} disabled={saving || !text.trim()} type="button">
            {saving ? 'Сохранение...' : 'Сохранить'}
          </button>
          <button className="btn btn--ghost" onClick={onClose} type="button">
            Отмена
          </button>
        </>
      }
    >
      <FieldRow label="Поле">
        <select className="select" value={fieldId} onChange={(e) => setFieldId(e.target.value)}>
          <option value="">Без привязки</option>
          {fields.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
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
      <FieldRow label="Тип события">
        <select className="select" value={type} onChange={(e) => setType(e.target.value)}>
          {Object.entries(EVENT_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </FieldRow>
      <FieldRow label="Текст записи">
        <textarea className="textarea" value={text} onChange={(e) => setText(e.target.value)} />
      </FieldRow>
    </Modal>
  );
}
