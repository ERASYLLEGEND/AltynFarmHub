import { listJournal, listTasks } from '../data.js';
import { describeError } from '../supabase.js';
import { isOutOfNorm, journalType, roleLabel } from '../roles.js';
import { esc, fmtDate, fmtDateTime, skeletonList, toast } from '../ui.js';
import { icon } from '../icons.js';

const pad = (n) => String(n).padStart(2, '0');
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function startOfMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
}

// ---------- Разбор периода ----------
function boundsOf(fromValue, toValue) {
  const from = fromValue ? new Date(`${fromValue}T00:00:00`) : null;
  const to = toValue ? new Date(`${toValue}T23:59:59`) : null;
  return { from, to };
}

function inRange(value, from, to) {
  if (!value) return false;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return false;
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

// ---------- Графики (без сторонних библиотек) ----------
function barsHtml(items, emptyText) {
  const max = items.reduce((m, i) => Math.max(m, i.value), 0);
  if (!items.length || max === 0) return `<div class="empty">${esc(emptyText)}</div>`;
  return `
    <ul class="bars">
      ${items
        .map((i) => {
          const width = Math.round((i.value / max) * 100);
          return `
          <li>
            <span class="bars__label">${esc(i.label)}</span>
            <span class="bars__track"><span class="bars__fill" style="width:${width}%"></span></span>
            <span class="bars__value">${i.value}${i.suffix ? esc(i.suffix) : ''}</span>
          </li>`;
        })
        .join('')}
    </ul>`;
}

function statTile(value, label) {
  return `<div class="stat-tile"><span class="stat__value">${value}</span><span class="stat__label">${esc(label)}</span></div>`;
}

function summaryHtml(summary) {
  return `
    <div class="stats">
      ${statTile(summary.totalTasks, 'Задач за период')}
      ${statTile(summary.doneTasks, 'Выполнено')}
      ${statTile(summary.openTasks, 'В работе')}
      ${statTile(summary.overdueTasks, 'Просрочено')}
      ${statTile(summary.totalEntries, 'Записей журнала')}
      ${statTile(summary.outOfNorm, 'Записей вне нормы')}
    </div>`;
}

// ---------- Экспорт в Excel ----------
function sheetTable(headers, rows) {
  return `
    <table border="1">
      <thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>
        ${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}
      </tbody>
    </table>`;
}

function buildExcel({ summary, tasks, entries, from, to }) {
  const period = `Период: ${from || 'начало'} - ${to || 'сегодня'}`;

  const summaryRows = [
    ['Задач за период', summary.totalTasks],
    ['Выполнено', summary.doneTasks],
    ['В работе', summary.openTasks],
    ['Просрочено', summary.overdueTasks],
    ['Записей журнала', summary.totalEntries],
    ['Записей вне нормы', summary.outOfNorm],
  ];

  const taskRows = tasks.map((t) => [
    t.title || '',
    t.assignee ? t.assignee.name : '',
    t.group ? t.group.name : '',
    t.due_date ? fmtDate(t.due_date) : '',
    t.done ? 'Выполнено' : 'В работе',
  ]);

  const entryRows = entries.map((e) => {
    const type = journalType(e.role, e.type) || { label: e.type, unit: '' };
    const value = e.value !== null && e.value !== undefined ? `${Number(e.value)}${type.unit ? ' ' + type.unit : ''}` : '';
    return [
      fmtDateTime(e.created_at),
      e.author ? e.author.name : '',
      e.author ? roleLabel(e.author) : '',
      type.label,
      value || e.text || '',
      isOutOfNorm(type, e.value) ? 'вне нормы' : '',
    ];
  });

  const html = `
    <html xmlns:x="urn:schemas-microsoft-com:office:excel">
      <head><meta charset="utf-8" /></head>
      <body>
        <h3>Отчёт AltynFarmHub</h3>
        <p>${esc(period)}</p>
        <h4>Сводка</h4>
        ${sheetTable(['Показатель', 'Значение'], summaryRows)}
        <h4>Задачи</h4>
        ${sheetTable(['Задача', 'Исполнитель', 'Группа', 'Срок', 'Статус'], taskRows)}
        <h4>Журнал</h4>
        ${sheetTable(['Дата', 'Автор', 'Роль', 'Тип', 'Значение', 'Отметка'], entryRows)}
      </body>
    </html>`;

  const blob = new Blob(['\ufeff' + html], { type: 'application/vnd.ms-excel;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `otchet-altynfarmhub-${isoDay(new Date())}.xls`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const reportsView = {
  title: 'Отчёты',
  render(ctx) {
    return `
      <div class="page-head">
        <div>
          <h1>Отчёты и графики</h1>
          <p class="page-head__sub">Сводка по задачам и журналу за выбранный период. Отчёт можно скачать в Excel.</p>
        </div>
        <span class="pill pill--muted">${icon('user', 14)} ${esc(roleLabel(ctx.profile))}</span>
      </div>

      <div class="card">
        <div class="card__head">
          <h2 class="card__title">Период</h2>
          <div class="inline">
            <input class="input" type="date" id="rep-from" style="width:auto" aria-label="Период с" value="${esc(startOfMonth())}" />
            <input class="input" type="date" id="rep-to" style="width:auto" aria-label="Период по" value="${esc(isoDay(new Date()))}" />
            <button class="btn btn--ghost btn--sm" id="rep-reset">Сбросить</button>
            <button class="btn" id="rep-export">${icon('download', 16)} Скачать Excel</button>
          </div>
        </div>
      </div>

      <div id="rep-body">${skeletonList(4)}</div>`;
  },

  async mount(root, ctx) {
    const body = root.querySelector('#rep-body');
    const fromEl = root.querySelector('#rep-from');
    const toEl = root.querySelector('#rep-to');
    const exportBtn = root.querySelector('#rep-export');

    let current = { summary: null, tasks: [], entries: [], from: '', to: '' };

    async function load() {
      body.innerHTML = skeletonList(4);
      try {
        const { from, to } = boundsOf(fromEl.value, toEl.value);
        const [allTasks, allEntries] = await Promise.all([listTasks({ limit: 500 }), listJournal({ limit: 500 })]);

        const tasks = allTasks.filter((t) => inRange(t.created_at, from, to));
        const entries = allEntries.filter((e) => inRange(e.created_at, from, to));

        const today = isoDay(new Date());
        const summary = {
          totalTasks: tasks.length,
          doneTasks: tasks.filter((t) => t.done).length,
          openTasks: tasks.filter((t) => !t.done).length,
          overdueTasks: tasks.filter((t) => !t.done && t.due_date && t.due_date < today).length,
          totalEntries: entries.length,
          outOfNorm: entries.filter((e) => isOutOfNorm(journalType(e.role, e.type), e.value)).length,
        };

        // Записи журнала по типам.
        const byType = new Map();
        entries.forEach((e) => {
          const t = journalType(e.role, e.type) || { label: e.type };
          byType.set(t.label, (byType.get(t.label) || 0) + 1);
        });
        const typeBars = Array.from(byType.entries())
          .map(([label, value]) => ({ label, value }))
          .sort((a, b) => b.value - a.value)
          .slice(0, 8);

        // Активность по дням.
        const byDay = new Map();
        const bump = (value) => {
          if (!value) return;
          const key = isoDay(new Date(value));
          byDay.set(key, (byDay.get(key) || 0) + 1);
        };
        tasks.forEach((t) => bump(t.created_at));
        entries.forEach((e) => bump(e.created_at));
        const dayBars = Array.from(byDay.entries())
          .sort((a, b) => (a[0] < b[0] ? -1 : 1))
          .map(([day, value]) => ({ label: fmtDate(day), value }));

        const taskBars = [
          { label: 'Выполнено', value: summary.doneTasks },
          { label: 'В работе', value: summary.openTasks },
          { label: 'Просрочено', value: summary.overdueTasks },
        ];

        current = { summary, tasks, entries, from: fromEl.value, to: toEl.value };

        body.innerHTML = `
          <div class="card">
            <div class="card__head"><h2 class="card__title">Сводка за период</h2></div>
            ${summaryHtml(summary)}
          </div>

          <div class="grid grid--2" style="margin-top:14px">
            <div class="card">
              <div class="card__head"><h2 class="card__title">Задачи по статусу</h2></div>
              ${barsHtml(taskBars, 'Задач за период нет.')}
            </div>
            <div class="card">
              <div class="card__head"><h2 class="card__title">Записи журнала по типам</h2></div>
              ${barsHtml(typeBars, 'Записей журнала за период нет.')}
            </div>
          </div>

          <div class="card" style="margin-top:14px">
            <div class="card__head"><h2 class="card__title">Активность по дням</h2></div>
            ${barsHtml(dayBars, 'Активности за период нет.')}
          </div>`;
      } catch (err) {
        body.innerHTML = `<div class="card"><div class="empty">${esc(describeError(err))}</div></div>`;
        toast(describeError(err), 'error');
      }
    }

    exportBtn.addEventListener('click', () => {
      if (!current.summary) {
        toast('Сначала дождитесь загрузки отчёта.', 'info');
        return;
      }
      try {
        buildExcel(current);
        toast('Отчёт скачан.', 'ok');
      } catch (err) {
        toast('Не удалось сформировать файл.', 'error');
      }
    });

    fromEl.addEventListener('change', load);
    toEl.addEventListener('change', load);
    root.querySelector('#rep-reset').addEventListener('click', () => {
      fromEl.value = '';
      toEl.value = '';
      load();
    });

    await load();
    ctx.cleanups.push(() => {});
  },
};
