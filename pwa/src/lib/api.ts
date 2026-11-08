// Доступ к данным: все чтения кэшируются в IndexedDB (для офлайна),
// записи при отсутствии сети уходят в офлайн-очередь.

import { supabase } from './supabase';
import { idbGet, idbSet } from './db';
import { enqueue } from './offlineQueue';
import type {
  FarmEvent,
  Field,
  InventoryItem,
  InventoryMovement,
  Machine,
  Profile,
  Role,
  Task,
  TaskStatus,
  Trip
} from './types';

export function isOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

// Чтение: сеть в приоритете; при ошибке отдаём последний кэш.
async function cached<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  try {
    const data = await fetcher();
    await idbSet(`cache:${key}`, data);
    return data;
  } catch (err) {
    const fallback = await idbGet<T>(`cache:${key}`);
    if (fallback !== null) return fallback;
    throw err;
  }
}

function unwrap<T>(res: { data: unknown; error: unknown }): T {
  if (res.error) throw res.error;
  return (res.data ?? []) as T;
}

// -------------------- Профили --------------------
export function listProfiles(): Promise<Profile[]> {
  return cached('profiles', async () =>
    unwrap<Profile[]>(await supabase.from('profiles').select('id, name, role, is_admin').order('name'))
  );
}

export async function getProfile(id: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, name, role, is_admin')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return (data as Profile) ?? null;
}

export async function updateProfileRole(id: string, role: Role): Promise<void> {
  const { error } = await supabase.from('profiles').update({ role }).eq('id', id);
  if (error) throw error;
}

// -------------------- Поля --------------------
export function listFields(): Promise<Field[]> {
  return cached('fields', async () =>
    unwrap<Field[]>(
      await supabase
        .from('fields')
        .select('id, name, crop, color, area_ha, geometry, created_by, created_at')
        .order('name')
    )
  );
}

export async function createField(payload: Partial<Field>): Promise<void> {
  const { error } = await supabase.from('fields').insert(payload);
  if (error) throw error;
}

export async function updateField(id: string, payload: Partial<Field>): Promise<void> {
  const { error } = await supabase.from('fields').update(payload).eq('id', id);
  if (error) throw error;
}

export async function deleteField(id: string): Promise<void> {
  const { error } = await supabase.from('fields').delete().eq('id', id);
  if (error) throw error;
}

// -------------------- Задачи --------------------
const TASK_SELECT =
  'id, title, description, due_date, assignee_id, field_id, status, photo_path, created_by, created_at, updated_at, ' +
  'assignee:profiles!tasks_assignee_id_fkey(id, name, role), ' +
  'field:fields!tasks_field_id_fkey(id, name, crop)';

export function listTasks(): Promise<Task[]> {
  return cached('tasks', async () =>
    unwrap<Task[]>(await supabase.from('tasks').select(TASK_SELECT).order('created_at', { ascending: false }))
  );
}

export async function createTask(payload: {
  title: string;
  description?: string | null;
  due_date?: string | null;
  assignee_id?: string | null;
  field_id?: string | null;
  created_by: string;
}): Promise<void> {
  const { error } = await supabase.from('tasks').insert({ ...payload, status: 'new', done: false });
  if (error) throw error;
}

export async function updateTask(id: string, payload: Partial<Task>): Promise<void> {
  const { error } = await supabase.from('tasks').update(payload).eq('id', id);
  if (error) throw error;
}

/** Смена статуса задачи. Без сети операция уходит в очередь. */
export async function setTaskStatus(id: string, status: TaskStatus, label: string): Promise<void> {
  const values = { status, done: status === 'done' };
  if (!isOnline()) {
    await enqueue({ table: 'tasks', action: 'update', values, match: { column: 'id', value: id }, label });
    return;
  }
  const { error } = await supabase.from('tasks').update(values).eq('id', id);
  if (error) throw error;
}

export async function deleteTask(id: string): Promise<void> {
  const { error } = await supabase.from('tasks').delete().eq('id', id);
  if (error) throw error;
}

// -------------------- Склад --------------------
export function listInventory(): Promise<InventoryItem[]> {
  return cached('inventory', async () =>
    unwrap<InventoryItem[]>(
      await supabase
        .from('inventory_items')
        .select('id, name, category, unit, quantity, min_quantity')
        .order('name')
    )
  );
}

export async function createInventoryItem(payload: Partial<InventoryItem>): Promise<void> {
  const { error } = await supabase.from('inventory_items').insert(payload);
  if (error) throw error;
}

export async function updateInventoryItem(id: string, payload: Partial<InventoryItem>): Promise<void> {
  const { error } = await supabase.from('inventory_items').update(payload).eq('id', id);
  if (error) throw error;
}

export async function deleteInventoryItem(id: string): Promise<void> {
  const { error } = await supabase.from('inventory_items').delete().eq('id', id);
  if (error) throw error;
}

export function listMovements(): Promise<InventoryMovement[]> {
  return cached('movements', async () =>
    unwrap<InventoryMovement[]>(
      await supabase
        .from('inventory_movements')
        .select('id, item_id, kind, quantity, note, created_by, created_at, item:inventory_items!inventory_movements_item_id_fkey(id, name, unit)')
        .order('created_at', { ascending: false })
        .limit(100)
    )
  );
}

/** Приход/расход. Без сети операция уходит в очередь. */
export async function addMovement(payload: {
  item_id: string;
  kind: 'in' | 'out';
  quantity: number;
  note?: string | null;
  created_by: string;
}): Promise<void> {
  if (!isOnline()) {
    await enqueue({ table: 'inventory_movements', action: 'insert', values: payload, label: 'Движение по складу' });
    return;
  }
  const { error } = await supabase.from('inventory_movements').insert(payload);
  if (error) throw error;
}

// -------------------- Техника --------------------
export function listMachines(): Promise<Machine[]> {
  return cached('machines', async () =>
    unwrap<Machine[]>(
      await supabase.from('machines').select('id, name, kind, plate, status, note').order('name')
    )
  );
}

export async function createMachine(payload: Partial<Machine>): Promise<void> {
  const { error } = await supabase.from('machines').insert(payload);
  if (error) throw error;
}

export async function updateMachine(id: string, payload: Partial<Machine>): Promise<void> {
  const { error } = await supabase.from('machines').update(payload).eq('id', id);
  if (error) throw error;
}

export async function deleteMachine(id: string): Promise<void> {
  const { error } = await supabase.from('machines').delete().eq('id', id);
  if (error) throw error;
}

// -------------------- Рейсы --------------------
const TRIP_SELECT =
  'id, machine_id, driver_id, task_id, cargo, from_place, to_place, planned_at, status, created_at, ' +
  'machine:machines!trips_machine_id_fkey(id, name, plate), ' +
  'driver:profiles!trips_driver_id_fkey(id, name)';

export function listTrips(): Promise<Trip[]> {
  return cached('trips', async () =>
    unwrap<Trip[]>(await supabase.from('trips').select(TRIP_SELECT).order('planned_at', { ascending: true }))
  );
}

export async function createTrip(payload: Partial<Trip>): Promise<void> {
  const { error } = await supabase.from('trips').insert(payload);
  if (error) throw error;
}

/** Смена статуса рейса. Без сети операция уходит в очередь. */
export async function setTripStatus(id: string, status: Trip['status']): Promise<void> {
  const values = { status };
  if (!isOnline()) {
    await enqueue({ table: 'trips', action: 'update', values, match: { column: 'id', value: id }, label: 'Статус рейса' });
    return;
  }
  const { error } = await supabase.from('trips').update(values).eq('id', id);
  if (error) throw error;
}

export async function deleteTrip(id: string): Promise<void> {
  const { error } = await supabase.from('trips').delete().eq('id', id);
  if (error) throw error;
}

// -------------------- Журнал событий --------------------
const EVENT_SELECT =
  'id, field_id, task_id, actor_id, type, text, created_at, ' +
  'actor:profiles!events_actor_id_fkey(id, name, role), ' +
  'field:fields!events_field_id_fkey(id, name)';

export function listEvents(limit = 100): Promise<FarmEvent[]> {
  return cached(`events`, async () =>
    unwrap<FarmEvent[]>(
      await supabase.from('events').select(EVENT_SELECT).order('created_at', { ascending: false }).limit(limit)
    )
  );
}

/** Запись в журнал. Без сети операция уходит в очередь. */
export async function addEvent(payload: {
  field_id?: string | null;
  task_id?: string | null;
  actor_id: string;
  type: string;
  text: string;
}): Promise<void> {
  if (!isOnline()) {
    await enqueue({ table: 'events', action: 'insert', values: payload, label: 'Запись в журнал' });
    return;
  }
  const { error } = await supabase.from('events').insert(payload);
  if (error) throw error;
}

export async function deleteEvent(id: string): Promise<void> {
  const { error } = await supabase.from('events').delete().eq('id', id);
  if (error) throw error;
}

// -------------------- Уведомления --------------------
export interface NotificationRow {
  id: string;
  text: string;
  key: string | null;
  data: Record<string, unknown> | null;
  read: boolean;
  created_at: string;
}

export function listNotifications(): Promise<NotificationRow[]> {
  return cached('notifications', async () =>
    unwrap<NotificationRow[]>(
      await supabase
        .from('notifications')
        .select('id, text, key, data, read, created_at')
        .order('created_at', { ascending: false })
        .limit(30)
    )
  );
}

export async function markNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await supabase.from('notifications').update({ read: true }).in('id', ids);
}

// -------------------- Фото задач --------------------
export const TASK_PHOTOS_BUCKET = 'task-photos';

/** Сжатие фото перед загрузкой (максимальная сторона 1280 px). */
export function compressImage(file: File, maxSide = 1280, quality = 0.82): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('canvas'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(url);
          if (blob) resolve(blob);
          else reject(new Error('compress'));
        },
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image'));
    };
    img.src = url;
  });
}

export async function uploadTaskPhoto(taskId: string, file: File): Promise<string> {
  const blob = await compressImage(file);
  const path = `${taskId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage
    .from(TASK_PHOTOS_BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: true });
  if (error) throw error;
  return path;
}

export async function signedPhotoUrl(path: string, seconds = 3600): Promise<string | null> {
  const { data, error } = await supabase.storage.from(TASK_PHOTOS_BUCKET).createSignedUrl(path, seconds);
  if (error) return null;
  return data?.signedUrl ?? null;
}

// -------------------- AI-помощник --------------------
export async function askAssistant(params: {
  mode: 'advice' | 'summary';
  question?: string;
  context: string;
}): Promise<string> {
  const { data, error } = await supabase.functions.invoke('ai-assistant', {
    body: { mode: params.mode, question: params.question ?? '', context: params.context }
  });
  if (error) {
    // Edge Function вернула ошибку: пробуем достать понятное сообщение.
    const message = await extractFunctionError(error);
    throw new Error(message);
  }
  const reply = (data as { reply?: string } | null)?.reply;
  if (!reply) throw new Error('ИИ вернул пустой ответ. Попробуйте ещё раз.');
  return reply;
}

async function extractFunctionError(error: unknown): Promise<string> {
  const anyError = error as { context?: Response; message?: string };
  try {
    if (anyError?.context) {
      const body = await anyError.context.json();
      if (body?.error) return String(body.error);
    }
  } catch {
    /* ignore */
  }
  return anyError?.message || 'Не удалось получить ответ ИИ.';
}
