// Очередь изменений для работы в поле без связи.
// Операции (задачи, отметки, складские движения) складываются в IndexedDB
// и отправляются в Supabase при появлении сети.

import { supabase } from './supabase';
import { idbDel, idbGet, idbSet } from './db';

export type QueueAction = 'insert' | 'update';

export interface QueuedOp {
  id: string;
  table: string;
  action: QueueAction;
  values: Record<string, unknown>;
  match?: { column: string; value: unknown };
  label: string;
  createdAt: string;
}

const QUEUE_KEY = 'offline-queue';

function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function listQueue(): Promise<QueuedOp[]> {
  return (await idbGet<QueuedOp[]>(QUEUE_KEY)) ?? [];
}

async function saveQueue(ops: QueuedOp[]): Promise<void> {
  await idbSet(QUEUE_KEY, ops);
}

export async function enqueue(op: Omit<QueuedOp, 'id' | 'createdAt'>): Promise<QueuedOp> {
  const ops = await listQueue();
  const item: QueuedOp = { ...op, id: uid(), createdAt: new Date().toISOString() };
  ops.push(item);
  await saveQueue(ops);
  return item;
}

export async function queueSize(): Promise<number> {
  return (await listQueue()).length;
}

export async function clearQueue(): Promise<void> {
  await idbDel(QUEUE_KEY);
}

// Отправляет все накопленные операции. Возвращает число успешных и ошибок.
export async function flushQueue(): Promise<{ done: number; failed: number }> {
  const ops = await listQueue();
  if (ops.length === 0) return { done: 0, failed: 0 };

  const remaining: QueuedOp[] = [];
  let done = 0;
  let failed = 0;

  for (const op of ops) {
    try {
      let query = supabase.from(op.table) as any;
      if (op.action === 'insert') {
        const { error } = await query.insert(op.values);
        if (error) throw error;
      } else {
        const match = op.match ?? { column: 'id', value: op.values.id };
        const { error } = await query.update(op.values).eq(match.column, match.value);
        if (error) throw error;
      }
      done += 1;
    } catch {
      failed += 1;
      remaining.push(op);
    }
  }

  await saveQueue(remaining);
  return { done, failed };
}
