import { useMemo, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useLoad } from '../hooks/useLoad';
import { useOnline } from '../hooks/useOnline';
import { useToast } from '../hooks/useToast';
import { Badge, Card, Empty, Field as FieldRow, Modal, PageHeader, Spinner } from '../components/ui';
import {
  addEvent,
  createTask,
  listFields,
  listProfiles,
  listTasks,
  setTaskStatus,
  signedPhotoUrl,
  updateTask,
  uploadTaskPhoto
} from '../lib/api';
import { fmtDate, fmtDateTime, isOverdue } from '../lib/format';
import { TASK_STATUS_LABELS, type Field, type Profile, type Task, type TaskStatus } from '../lib/types';

const STATUS_ORDER: TaskStatus[] = ['new', 'in_progress', 'done'];

export function Tasks() {
  const { profile, userId } = useAuth();
  const online = useOnline();
  const { show } = useToast();

  const { data, loading, error, reload } = useLoad(async () => {
    const [tasks, profiles, fields] = await Promise.all([listTasks(), listProfiles(), listFields()]);
    return { tasks, profiles: profiles as Profile[], fields: fields as Field[] };
  });

  const [filter, setFilter] = useState<TaskStatus | 'all'>('all');
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Task | null>(null);

  const role = profile?.role ?? 'farmer';
  const canCreate = role === 'farmer' || role === 'technologist';

  const tasks = data?.tasks ?? [];
  const visible = useMemo(() => {
    const list = filter === 'all' ? tasks : tasks.filter((t) => t.status === filter);
    return list;
  }, [tasks, filter]);

  const openTask = (task: Task) => {
    setSelected(task);
    setOpen(true);
  };

  const changeStatus = async (task: Task, status: TaskStatus) => {
    try {
      await setTaskStatus(task.id, status, `Задача: ${task.title}`);
      show(online ? 'Статус обновлён' : 'Сохранено локально, отправим при появлении сети', online ? 'success' : 'info');
      setSelected({ ...task, status });
      reload();
    } catch (err) {
      show(err instanceof Error ? err.message : 'Не удалось изменить статус', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Задачи"
        subtitle={online ? 'Назначение работ и контроль выполнения' : 'Офлайн: изменения сохранятся в очередь'}
        action={
          canCreate ? (
            <button className="btn btn--primary btn--sm" onClick={() => { setSelected(null); setOpen(true); }} type="button">
              Новая задача
            </button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap gap-2">
        {(['all', ...STATUS_ORDER] as const).map((key) => (
          <button
            key={key}
            className={`btn btn--sm ${filter === key ? 'btn--primary' : 'btn--ghost'}`}
            onClick={() => setFilter(key)}
            type="button"
          >
            {key === 'all' ? 'Все' : TASK_STATUS_LABELS[key]}
          </button>
        ))}
      </div>

      {loading ? <Spinner label="Загрузка задач..." /> : null}
      {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}

      {!loading && visible.length === 0 ? (
        <Empty title="Задач нет" hint="Измените фильтр или создайте новую задачу." />
      ) : (
        <div className="space-y-2">
          {visible.map((task) => (
            <button key={task.id} className="card w-full p-3 text-left" onClick={() => openTask(task)} type="button">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{task.title}</p>
                  <p className="muted text-xs">
                    {task.field?.name ? `${task.field.name} · ` : ''}
                    {task.assignee?.name ? `Исполнитель: ${task.assignee.name} · ` : ''}
                    срок: {fmtDate(task.due_date)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Badge kind={task.status === 'done' ? 'green' : task.status === 'in_progress' ? 'gold' : 'muted'}>
                    {TASK_STATUS_LABELS[task.status]}
                  </Badge>
                  {isOverdue(task.due_date, task.status) ? <span className="text-xs text-red-700">Просрочено</span> : null}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {open ? (
        <TaskModal
          key={selected?.id ?? 'new'}
          task={selected}
          profiles={data?.profiles ?? []}
          fields={data?.fields ?? []}
          currentUserId={userId}
          canCreate={canCreate}
          online={online}
          onClose={() => setOpen(false)}
          onChanged={() => {
            setOpen(false);
            reload();
          }}
          onStatus={changeStatus}
          onToast={show}
        />
      ) : null}
    </div>
  );
}

interface TaskModalProps {
  task: Task | null;
  profiles: Profile[];
  fields: Field[];
  currentUserId: string | null;
  canCreate: boolean;
  online: boolean;
  onClose: () => void;
  onChanged: () => void;
  onStatus: (task: Task, status: TaskStatus) => Promise<void>;
  onToast: (message: string, kind?: 'success' | 'error' | 'info') => void;
}

function TaskModal({
  task,
  profiles,
  fields,
  currentUserId,
  canCreate,
  online,
  onClose,
  onChanged,
  onStatus,
  onToast
}: TaskModalProps) {
  const isNew = !task;
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [dueDate, setDueDate] = useState(task?.due_date ?? '');
  const [assigneeId, setAssigneeId] = useState(task?.assignee_id ?? '');
  const [fieldId, setFieldId] = useState(task?.field_id ?? '');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [busyPhoto, setBusyPhoto] = useState(false);

  const canStatus =
    task != null &&
    (currentUserId === task.assignee_id || currentUserId === task.created_by || canCreate);

  const create = async () => {
    if (!currentUserId || !title.trim()) return;
    setSaving(true);
    try {
      await createTask({
        title: title.trim(),
        description: description.trim() || null,
        due_date: dueDate || null,
        assignee_id: assigneeId || null,
        field_id: fieldId || null,
        created_by: currentUserId
      });
      onToast('Задача создана', 'success');
      onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Не удалось создать задачу', 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveNote = async () => {
    if (!task || !currentUserId || !note.trim()) return;
    try {
      await addEvent({
        task_id: task.id,
        field_id: task.field_id,
        actor_id: currentUserId,
        type: 'note',
        text: note.trim()
      });
      onToast(online ? 'Заметка добавлена' : 'Заметка в очереди', online ? 'success' : 'info');
      setNote('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Не удалось добавить заметку', 'error');
    }
  };

  const attachPhoto = async (file: File) => {
    if (!task) return;
    setBusyPhoto(true);
    try {
      const path = await uploadTaskPhoto(task.id, file);
      await updateTask(task.id, { photo_path: path });
      const url = await signedPhotoUrl(path);
      setPhotoUrl(url);
      onToast('Фото загружено', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Не удалось загрузить фото', 'error');
    } finally {
      setBusyPhoto(false);
    }
  };

  return (
    <Modal
      open
      title={isNew ? 'Новая задача' : 'Задача'}
      onClose={onClose}
      footer={
        isNew ? (
          <>
            <button className="btn btn--primary" onClick={() => void create()} disabled={saving || !title.trim()} type="button">
              {saving ? 'Сохранение...' : 'Создать'}
            </button>
            <button className="btn btn--ghost" onClick={onClose} type="button">
              Отмена
            </button>
          </>
        ) : undefined
      }
    >
      {isNew ? (
        <>
          <FieldRow label="Название">
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </FieldRow>
          <FieldRow label="Описание">
            <textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} />
          </FieldRow>
          <FieldRow label="Срок">
            <input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </FieldRow>
          <FieldRow label="Исполнитель">
            <select className="select" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              <option value="">Не назначен</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </FieldRow>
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
        </>
      ) : task ? (
        <>
          <div>
            <h3 className="font-semibold">{task.title}</h3>
            <p className="muted mt-1 text-sm">
              Срок: {fmtDate(task.due_date)} · создана {fmtDateTime(task.created_at)}
            </p>
            {task.field?.name ? <p className="muted text-sm">Поле: {task.field.name}</p> : null}
            {task.assignee?.name ? <p className="muted text-sm">Исполнитель: {task.assignee.name}</p> : null}
            {task.description ? <p className="mt-2 text-sm">{task.description}</p> : null}
          </div>

          {canStatus ? (
            <div>
              <span className="label">Статус</span>
              <div className="flex flex-wrap gap-2">
                {STATUS_ORDER.map((s) => (
                  <button
                    key={s}
                    className={`btn btn--sm ${task.status === s ? 'btn--primary' : 'btn--ghost'}`}
                    onClick={() => void onStatus(task, s)}
                    type="button"
                  >
                    {TASK_STATUS_LABELS[s]}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <Badge kind="gold">{TASK_STATUS_LABELS[task.status]}</Badge>
          )}

          <div>
            <span className="label">Заметка в журнал</span>
            <textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="btn btn--ghost btn--sm mt-2" onClick={() => void saveNote()} disabled={!note.trim()} type="button">
              Добавить заметку
            </button>
          </div>

          <div>
            <span className="label">Фото с места работ</span>
            {photoUrl ? (
              <img src={photoUrl} alt="Фото задачи" className="mb-2 w-full rounded border" style={{ borderColor: 'var(--border)' }} />
            ) : null}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              disabled={busyPhoto || !online}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void attachPhoto(file);
              }}
            />
            {!online ? <p className="muted mt-1 text-xs">Фото можно загрузить при появлении сети.</p> : null}
          </div>

          <p className="muted text-xs">Заметки и смена статуса сохраняются даже без сети и отправятся автоматически.</p>
        </>
      ) : null}
    </Modal>
  );
}
