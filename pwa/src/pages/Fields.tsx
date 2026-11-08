import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useLoad } from '../hooks/useLoad';
import { useToast } from '../hooks/useToast';
import { Card, Empty, Field as FieldRow, Modal, PageHeader, Spinner, Badge } from '../components/ui';
import { FieldsMap } from '../components/FieldsMap';
import { createField, deleteField, listFields } from '../lib/api';
import { fmtNumber } from '../lib/format';
import { CROP_COLORS, CROP_LABELS, type Field, type GeoPolygon } from '../lib/types';

export function Fields() {
  const { profile } = useAuth();
  const { show } = useToast();
  const { data, loading, error, reload } = useLoad(listFields);

  const [draft, setDraft] = useState<{ geometry: GeoPolygon; areaHa: number } | null>(null);
  const [name, setName] = useState('');
  const [crop, setCrop] = useState('wheat');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Field | null>(null);

  const isFarmer = profile?.role === 'farmer';

  const fields = data ?? [];

  const startCreate = (geometry: GeoPolygon, areaHa: number) => {
    setDraft({ geometry, areaHa });
    setName('');
    setCrop('wheat');
  };

  const saveField = async () => {
    if (!draft || !name.trim()) return;
    setSaving(true);
    try {
      await createField({
        name: name.trim(),
        crop,
        color: CROP_COLORS[crop] ?? '#1e5a3c',
        area_ha: Number(draft.areaHa.toFixed(2)),
        geometry: draft.geometry,
        created_by: profile?.id ?? null
      });
      show('Поле добавлено', 'success');
      setDraft(null);
      reload();
    } catch (err) {
      show(err instanceof Error ? err.message : 'Не удалось сохранить поле', 'error');
    } finally {
      setSaving(false);
    }
  };

  const removeField = async () => {
    if (!confirmDelete) return;
    try {
      await deleteField(confirmDelete.id);
      show('Поле удалено', 'success');
      setConfirmDelete(null);
      reload();
    } catch (err) {
      show(err instanceof Error ? err.message : 'Не удалось удалить поле', 'error');
    }
  };

  const totalArea = fields.reduce((sum, f) => sum + (f.area_ha ?? 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Карта полей"
        subtitle={`${fields.length} полей · ${fmtNumber(totalArea, 1)} га`}
      />

      {loading ? <Spinner label="Загрузка полей..." /> : null}
      {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}

      {!loading ? (
        <FieldsMap fields={fields} editable={isFarmer} onCreate={startCreate} />
      ) : null}

      {!isFarmer ? (
        <p className="muted text-xs">Рисовать и изменять границы полей может только роль «Фермер».</p>
      ) : null}

      {fields.length === 0 && !loading ? (
        <Empty
          title="Полей пока нет"
          hint={isFarmer ? 'Нажмите «Нарисовать новое поле» и отметьте углы участка.' : 'Границы полей ещё не заданы.'}
        />
      ) : (
        <Card>
          <h2 className="mb-3 font-semibold">Список полей</h2>
          <ul className="space-y-2">
            {fields.map((f) => (
              <li key={f.id} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{f.name}</p>
                  <p className="muted text-xs">
                    {CROP_LABELS[f.crop] ?? f.crop} · {fmtNumber(f.area_ha, 1)} га
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge kind="muted">
                    <span
                      className="mr-1 inline-block h-2.5 w-2.5 rounded-full"
                      style={{ background: f.color || CROP_COLORS[f.crop] || '#1e5a3c' }}
                    />
                    {CROP_LABELS[f.crop] ?? f.crop}
                  </Badge>
                  {isFarmer ? (
                    <button className="btn btn--ghost btn--sm" onClick={() => setConfirmDelete(f)} type="button">
                      Удалить
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Modal
        open={Boolean(draft)}
        title="Новое поле"
        onClose={() => setDraft(null)}
        footer={
          <>
            <button className="btn btn--primary" onClick={() => void saveField()} disabled={saving || !name.trim()} type="button">
              {saving ? 'Сохранение...' : 'Сохранить'}
            </button>
            <button className="btn btn--ghost" onClick={() => setDraft(null)} type="button">
              Отмена
            </button>
          </>
        }
      >
        <p className="muted text-sm">Площадь участка: {fmtNumber(draft?.areaHa ?? 0, 2)} га</p>
        <FieldRow label="Название поля">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </FieldRow>
        <FieldRow label="Культура">
          <select className="select" value={crop} onChange={(e) => setCrop(e.target.value)}>
            {Object.entries(CROP_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </FieldRow>
      </Modal>

      <Modal
        open={Boolean(confirmDelete)}
        title="Удалить поле?"
        onClose={() => setConfirmDelete(null)}
        footer={
          <>
            <button className="btn btn--primary" onClick={() => void removeField()} type="button">
              Удалить
            </button>
            <button className="btn btn--ghost" onClick={() => setConfirmDelete(null)} type="button">
              Отмена
            </button>
          </>
        }
      >
        <p className="text-sm">
          Поле «{confirmDelete?.name}» и связанные записи журнала будут удалены. Действие необратимо.
        </p>
      </Modal>
    </div>
  );
}
