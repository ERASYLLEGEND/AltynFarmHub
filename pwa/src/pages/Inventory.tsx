import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useLoad } from '../hooks/useLoad';
import { useOnline } from '../hooks/useOnline';
import { useToast } from '../hooks/useToast';
import { Badge, Card, Empty, Field as FieldRow, Modal, PageHeader, Spinner } from '../components/ui';
import {
  addMovement,
  createInventoryItem,
  listInventory,
  listMovements
} from '../lib/api';
import { fmtDateTime, fmtNumber } from '../lib/format';
import {
  INVENTORY_CATEGORY_LABELS,
  type InventoryCategory,
  type InventoryItem
} from '../lib/types';

export function Inventory() {
  const { profile } = useAuth();
  const online = useOnline();
  const { show } = useToast();
  const { data, loading, error, reload } = useLoad(async () => {
    const [items, movements] = await Promise.all([listInventory(), listMovements()]);
    return { items, movements };
  });

  const canEdit = profile?.role === 'farmer' || profile?.role === 'storekeeper';

  const [moving, setMoving] = useState<InventoryItem | null>(null);
  const [creating, setCreating] = useState(false);

  const items = data?.items ?? [];
  const movements = data?.movements ?? [];
  const lowCount = items.filter((i) => i.quantity <= i.min_quantity).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Склад"
        subtitle={
          lowCount > 0
            ? `${lowCount} позиций ниже минимума`
            : 'Остатки в норме'
        }
        action={
          canEdit ? (
            <button className="btn btn--primary btn--sm" onClick={() => setCreating(true)} type="button">
              Добавить позицию
            </button>
          ) : undefined
        }
      />

      {loading ? <Spinner label="Загрузка склада..." /> : null}
      {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}

      {!loading && items.length === 0 ? (
        <Empty title="Склад пуст" hint="Добавьте семена, удобрения, ГСМ или запчасти." />
      ) : (
        <div className="space-y-2">
          {items.map((item) => {
            const low = item.quantity <= item.min_quantity;
            return (
              <Card key={item.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{item.name}</p>
                    <p className="muted text-xs">
                      {INVENTORY_CATEGORY_LABELS[item.category]} · минимум {fmtNumber(item.min_quantity, 2)} {item.unit}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className={`font-semibold ${low ? 'text-red-700' : ''}`}>
                      {fmtNumber(item.quantity, 2)} {item.unit}
                    </span>
                    {low ? <Badge kind="danger">Низкий остаток</Badge> : null}
                  </div>
                </div>
                {canEdit ? (
                  <div className="mt-3 flex gap-2">
                    <button className="btn btn--gold btn--sm" onClick={() => setMoving(item)} type="button">
                      Приход / расход
                    </button>
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}

      <Card>
        <h2 className="mb-3 font-semibold">Последнее движение</h2>
        {movements.length === 0 ? (
          <p className="muted text-sm">Движений пока не было.</p>
        ) : (
          <ul className="space-y-2">
            {movements.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm">{m.item?.name ?? 'Позиция'}</p>
                  <p className="muted text-xs">
                    {fmtDateTime(m.created_at)}
                    {m.note ? ` · ${m.note}` : ''}
                  </p>
                </div>
                <Badge kind={m.kind === 'in' ? 'green' : 'gold'}>
                  {m.kind === 'in' ? '+' : '−'}
                  {fmtNumber(m.quantity, 2)} {m.item?.unit ?? ''}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {creating ? (
        <CreateItemModal
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            reload();
            show('Позиция добавлена', 'success');
          }}
          onError={(msg) => show(msg, 'error')}
        />
      ) : null}

      {moving ? (
        <MovementModal
          item={moving}
          userId={profile?.id ?? null}
          online={online}
          onClose={() => setMoving(null)}
          onDone={(message) => {
            setMoving(null);
            reload();
            show(message, online ? 'success' : 'info');
          }}
          onError={(msg) => show(msg, 'error')}
        />
      ) : null}
    </div>
  );
}

function CreateItemModal({
  onClose,
  onDone,
  onError
}: {
  onClose: () => void;
  onDone: () => void;
  onError: (message: string) => void;
}) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<InventoryCategory>('seeds');
  const [unit, setUnit] = useState('кг');
  const [quantity, setQuantity] = useState('0');
  const [minQuantity, setMinQuantity] = useState('0');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await createInventoryItem({
        name: name.trim(),
        category,
        unit: unit.trim() || 'шт',
        quantity: Number(quantity) || 0,
        min_quantity: Number(minQuantity) || 0
      });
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
      title="Новая позиция"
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
      <FieldRow label="Наименование">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </FieldRow>
      <FieldRow label="Категория">
        <select className="select" value={category} onChange={(e) => setCategory(e.target.value as InventoryCategory)}>
          {Object.entries(INVENTORY_CATEGORY_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </FieldRow>
      <FieldRow label="Единица измерения">
        <input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} />
      </FieldRow>
      <FieldRow label="Начальный остаток">
        <input className="input" type="number" min="0" step="0.001" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </FieldRow>
      <FieldRow label="Минимальный остаток">
        <input className="input" type="number" min="0" step="0.001" value={minQuantity} onChange={(e) => setMinQuantity(e.target.value)} />
      </FieldRow>
    </Modal>
  );
}

function MovementModal({
  item,
  userId,
  online,
  onClose,
  onDone,
  onError
}: {
  item: InventoryItem;
  userId: string | null;
  online: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [kind, setKind] = useState<'in' | 'out'>('out');
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const value = Number(quantity);
    if (!userId || !value || value <= 0) return;
    setSaving(true);
    try {
      await addMovement({ item_id: item.id, kind, quantity: value, note: note.trim() || null, created_by: userId });
      onDone(online ? 'Движение учтено' : 'Движение сохранено, отправим при появлении сети');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Не удалось сохранить движение');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title={item.name}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--primary" onClick={() => void save()} disabled={saving || !Number(quantity)} type="button">
            {saving ? 'Сохранение...' : 'Сохранить'}
          </button>
          <button className="btn btn--ghost" onClick={onClose} type="button">
            Отмена
          </button>
        </>
      }
    >
      <p className="muted text-sm">
        Текущий остаток: {fmtNumber(item.quantity, 2)} {item.unit}
      </p>
      <div className="flex gap-2">
        <button className={`btn flex-1 ${kind === 'in' ? 'btn--primary' : 'btn--ghost'}`} onClick={() => setKind('in')} type="button">
          Приход
        </button>
        <button className={`btn flex-1 ${kind === 'out' ? 'btn--primary' : 'btn--ghost'}`} onClick={() => setKind('out')} type="button">
          Расход
        </button>
      </div>
      <FieldRow label={`Количество, ${item.unit}`}>
        <input className="input" type="number" min="0" step="0.001" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </FieldRow>
      <FieldRow label="Примечание">
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
      </FieldRow>
      {!online ? <p className="muted text-xs">Нет сети: движение попадёт в очередь и синхронизируется автоматически.</p> : null}
    </Modal>
  );
}
