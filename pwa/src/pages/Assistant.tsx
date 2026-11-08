import { useState } from 'react';
import { useLoad } from '../hooks/useLoad';
import { useOnline } from '../hooks/useOnline';
import { Badge, Card, Field as FieldRow, PageHeader, Spinner } from '../components/ui';
import { askAssistant, listFields, listInventory, listMachines, listTasks, listTrips } from '../lib/api';
import { idbGet, idbSet } from '../lib/db';
import { fmtNumber, todayISO } from '../lib/format';
import { CROP_LABELS, MACHINE_STATUS_LABELS, TASK_STATUS_LABELS } from '../lib/types';

export function Assistant() {
  const online = useOnline();
  const { data, loading } = useLoad(async () => {
    const [fields, tasks, inventory, machines, trips] = await Promise.all([
      listFields(),
      listTasks(),
      listInventory(),
      listMachines(),
      listTrips()
    ]);
    return { fields, tasks, inventory, machines, trips };
  });

  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cached, setCached] = useState(false);

  const buildContext = (): string => {
    if (!data) return '';
    const fields = data.fields
      .map((f) => `${f.name}: ${CROP_LABELS[f.crop] ?? f.crop}, ${fmtNumber(f.area_ha, 1)} га`)
      .join('; ');
    const tasks = data.tasks
      .slice(0, 20)
      .map((t) => `${t.title} [${TASK_STATUS_LABELS[t.status]}]${t.due_date ? ` срок ${t.due_date}` : ''}`)
      .join('; ');
    const inventory = data.inventory
      .map((i) => `${i.name}: ${fmtNumber(i.quantity, 2)} ${i.unit} (мин ${fmtNumber(i.min_quantity, 2)})`)
      .join('; ');
    const machines = data.machines
      .map((m) => `${m.name}: ${MACHINE_STATUS_LABELS[m.status]}`)
      .join('; ');
    const trips = data.trips
      .slice(0, 10)
      .map((t) => `${t.cargo ?? 'груз'} ${t.from_place ?? '?'}→${t.to_place ?? '?'}`)
      .join('; ');
    return [
      `Поля (${data.fields.length}): ${fields || 'нет'}`,
      `Задачи: ${tasks || 'нет'}`,
      `Склад: ${inventory || 'нет'}`,
      `Техника: ${machines || 'нет'}`,
      `Рейсы: ${trips || 'нет'}`
    ].join('\n');
  };

  const run = async (mode: 'advice' | 'summary') => {
    setBusy(true);
    setError(null);
    setAnswer(null);
    setCached(false);
    const cacheKey = `ai:${localStorage.getItem('af-uid') ?? 'anon'}:${mode}:${mode === 'advice' ? question.trim().toLowerCase() : 'daily'}:${todayISO()}`;
    try {
      const reply = await askAssistant({ mode, question: mode === 'advice' ? question : undefined, context: buildContext() });
      setAnswer(reply);
      await idbSet(cacheKey, reply);
    } catch (err) {
      // Лимиты и сбои: сначала пробуем кэш за сегодня, затем показываем ошибку с кнопкой «Повторить».
      const fallback = await idbGet<string>(cacheKey);
      if (fallback) {
        setAnswer(fallback);
        setCached(true);
      } else {
        setError(err instanceof Error ? err.message : 'Не удалось получить ответ ИИ.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="ИИ-помощник" subtitle="Советы по данным хозяйства и сводка за день" />

      {!online ? (
        <p className="badge badge--danger block">Нет сети. ИИ-помощник недоступен, попробуйте позже.</p>
      ) : null}

      <Card>
        <FieldRow label="Спросите помощника" hint="Например: чем обработать поле Северное от сорняков?">
          <textarea
            className="textarea"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ваш вопрос по хозяйству"
          />
        </FieldRow>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            className="btn btn--primary"
            onClick={() => void run('advice')}
            disabled={busy || !question.trim() || !online}
            type="button"
          >
            {busy ? 'Думаю...' : 'Получить совет'}
          </button>
          <button className="btn btn--gold" onClick={() => void run('summary')} disabled={busy || !online} type="button">
            Сводка за день
          </button>
        </div>
      </Card>

      {loading ? <Spinner label="Собираю данные хозяйства..." /> : null}

      {busy ? <Spinner label="ИИ готовит ответ..." /> : null}

      {error ? (
        <Card>
          <p className="text-sm font-medium text-red-700">{error}</p>
          <button className="btn btn--primary btn--sm mt-3" onClick={() => void run(question.trim() ? 'advice' : 'summary')} type="button">
            Повторить
          </button>
        </Card>
      ) : null}

      {answer ? (
        <Card>
          <div className="mb-2 flex items-center gap-2">
            <h2 className="font-semibold">Ответ</h2>
            {cached ? <Badge kind="muted">из кэша</Badge> : null}
          </div>
          <p className="whitespace-pre-wrap text-sm">{answer}</p>
          {question.trim() ? (
            <button className="btn btn--ghost btn--sm mt-3" onClick={() => void run('advice')} type="button">
              Повторить запрос
            </button>
          ) : null}
        </Card>
      ) : null}

      <p className="muted text-xs">
        Ключ Gemini хранится только в секретах сервера и недоступен в приложении. При исчерпании лимита покажем кэш и кнопку повтора.
      </p>
    </div>
  );
}
