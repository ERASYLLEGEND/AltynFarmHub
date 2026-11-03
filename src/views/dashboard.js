import { listGroups, listJournal, listMyTasks, listTasks, listWorkers } from '../data.js';
import { describeError } from '../supabase.js';
import { ROLES, isOutOfNorm, journalType, roleLabel } from '../roles.js';
import { esc, fmtDate, fmtDateTime, skeletonList, toast, todayISO } from '../ui.js';
import { icon } from '../icons.js';
import { journalFormHtml, journalListHtml, mountJournalForm } from './journal.js';
import { mountTaskList, taskListHtml } from './tasks.js';
import { navigate } from '../router.js';

// Заголовки карточек по ролям.
const RECENT_TITLE = {
  tractorist: 'Журнал простоев и заправок',
  technologist: 'Журнал влажности и температуры',
  storekeeper: 'Учет потерь с причиной',
  logistic: 'Маршрут и статусы доставок',
  farmer: 'Последние записи журнала',
};

const PRIMARY_TITLE = {
  technologist: 'График обработок',
  storekeeper: 'Температура и влажность по камерам',
  logistic: 'Маршрут на день',
};

function entryFiltersFor(role) {
  switch (role) {
    case 'technologist':
      return { primary: (e) => e.type === 'treatment', recent: null };
    case 'storekeeper':
      return { primary: (e) => e.type === 'chamber_temperature' || e.type === 'chamber_humidity', recent: (e) => e.type === 'loss' || e.type === 'loss_reason' };
    case 'logistic':
      return { primary: (e) => e.type === 'route' || e.type === 'delivery_status', recent: null };
    default:
      return { primary: null, recent: null };
  }
}

// Блок критических оповещений: показывается только при реальных проблемах.
function setAlerts(el, items) {
  if (!el) return;
  if (!items.length) {
    el.innerHTML = '';
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.innerHTML = `
    <div class="card">
      <div class="card__head"><h2 class="card__title">На что обратить внимание сегодня</h2></div>
      <ul class="list">${items.map((h) => `<li><div class="row__title">${esc(h)}</div></li>`).join('')}</ul>
    </div>`;
}

function singleEntryHtml(entry) {
  if (!entry) return '<div class="empty">Записей пока нет.</div>';
  const t = journalType(entry.role, entry.type) || { label: entry.type, unit: '' };
  const out = isOutOfNorm(t, entry.value);
  const value = entry.value !== null && entry.value !== undefined ? `${Number(entry.value)}${t.unit ? ' ' + t.unit : ''}` : entry.text || '';
  return `
    <li class="${out ? 'row--warn' : ''}">
      <div class="row__main">
        <div class="row__title">${esc(t.label)}: ${esc(value)}
          ${out ? `<span class="warn-note">${icon('warning', 14)} Вне нормы</span>` : ''}
        </div>
        <div class="row__meta">
          <span>${entry.author ? esc(entry.author.name) : ''}</span>
          <span>${esc(fmtDateTime(entry.created_at))}</span>
        </div>
      </div>
    </li>`;
}

export const dashboardView = {
  title: 'Главная',
  render(ctx) {
    const role = ctx.profile.role;
    const isAdmin = !!ctx.profile.is_admin;
    const sub = isAdmin
      ? 'Служебный аккаунт с полным доступом ко всем данным сервиса.'
      : ROLES[role]
      ? ROLES[role].start
      : 'Рабочий кабинет команды.';
    return `
      <div class="page-head">
        <div>
          <h1>Здравствуйте, ${esc(ctx.profile.name)}</h1>
          <p class="page-head__sub">${esc(sub)}</p>
        </div>
        ${
          isAdmin
            ? ''
            : `<span class="pill pill--muted">${icon('user', 14)} ${esc(roleLabel(ctx.profile))}</span>`
        }
      </div>

      <div id="dash-alerts" hidden></div>
      <div id="dash-body">${skeletonList(3)}</div>`;
  },

  async mount(root, ctx) {
    const body = root.querySelector('#dash-body');
    const alerts = root.querySelector('#dash-alerts');
    const role = ctx.profile.role;
    const meId = ctx.profile.id;

    try {
      if (role === 'farmer') {
        await renderFarmer(body, ctx, alerts);
      } else {
        await renderOperator(body, ctx, role, meId, alerts);
      }
    } catch (err) {
      body.innerHTML = `<div class="card"><div class="empty">${esc(describeError(err))}</div></div>`;
      toast(describeError(err), 'error');
    }
  },
};

// ---------- Фермер: сводка команды ----------
async function renderFarmer(body, ctx, alerts) {
  const today = todayISO();
  const [tasks, groups, workers] = await Promise.all([listTasks({ date: today }), listGroups(), listWorkers()]);
  const done = tasks.filter((t) => t.done).length;
  const overdue = tasks.filter((t) => !t.done && t.due_date && t.due_date < today).length;
  setAlerts(alerts, overdue ? [`Просроченных задач: ${overdue}`] : []);

  body.innerHTML = `
    <div class="stats">
      <div class="card"><div class="stat"><span class="stat__value">${tasks.length}</span><span class="stat__label">Задач на сегодня</span></div></div>
      <div class="card"><div class="stat"><span class="stat__value">${done}</span><span class="stat__label">Выполнено</span></div></div>
      <div class="card"><div class="stat"><span class="stat__value">${groups.length}</span><span class="stat__label">Групп</span></div></div>
      <div class="card"><div class="stat"><span class="stat__value">${workers.length}</span><span class="stat__label">Работников в базе</span></div></div>
    </div>

    <div class="card">
      <div class="card__head">
        <h2 class="card__title">Сводка задач команды на ${esc(fmtDate(today))}</h2>
        <div class="inline">
          <button class="btn btn--ghost btn--sm" id="dash-go-tasks">${icon('clipboard', 15)} Все задачи</button>
          <button class="btn btn--ghost btn--sm" id="dash-go-groups">${icon('users', 15)} Группы</button>
        </div>
      </div>
      ${overdue ? `<p class="warn-note">${icon('warning', 14)} Просроченных задач: ${overdue}</p>` : ''}
      <div id="dash-tasks">${taskListHtml(tasks, ctx, { emptyText: 'На сегодня задач нет.' })}</div>
    </div>`;

  mountTaskList(body.querySelector('#dash-tasks'), ctx, async () => {
    await renderFarmer(body, ctx);
  });
  body.querySelector('#dash-go-tasks').addEventListener('click', () => navigate('/tasks'));
  body.querySelector('#dash-go-groups').addEventListener('click', () => navigate('/groups'));
}

// ---------- Остальные роли: профильный блок + журнал ----------
async function renderOperator(body, ctx, role, meId, alerts) {
  const filters = entryFiltersFor(role);
  const today = todayISO();

  let primaryBlock = '';
  if (role === 'tractorist') {
    primaryBlock = `
      <div class="card">
        <div class="card__head">
          <h2 class="card__title">Задачи на сегодня</h2>
          <button class="btn btn--ghost btn--sm" id="dash-go-tasks">${icon('clipboard', 15)} Все задачи</button>
        </div>
        <div id="dash-tasks">${skeletonList(3)}</div>
      </div>`;
  } else {
    primaryBlock = `
      <div class="card">
        <div class="card__head"><h2 class="card__title">${esc(PRIMARY_TITLE[role] || 'Сводка')}</h2></div>
        <div id="dash-primary">${skeletonList(3)}</div>
      </div>`;
  }

  body.innerHTML = `
    ${primaryBlock}
    <div class="card">
      <div class="card__head">
        <h2 class="card__title">Новая запись: ${esc(RECENT_TITLE[role] || 'журнал')}</h2>
        <button class="btn btn--ghost btn--sm" id="dash-go-journal">${icon('notebook', 15)} Весь журнал</button>
      </div>
      ${journalFormHtml(role, 'dash')}
    </div>
    <div class="card">
      <div class="card__head"><h2 class="card__title">Последние записи</h2></div>
      <div id="dash-recent">${skeletonList(3)}</div>
    </div>`;

  const reload = async () => {
    const entries = await listJournal({ limit: 60 });
    const outOfNorm = entries.filter((e) => isOutOfNorm(journalType(e.role, e.type), e.value)).length;
    setAlerts(alerts, outOfNorm ? [`Записей журнала вне нормы: ${outOfNorm}`] : []);
    renderRecent(entries);
    renderPrimary(entries);
  };

  function renderRecent(entries) {
    const list = filters.recent ? entries.filter(filters.recent) : entries;
    const el = body.querySelector('#dash-recent');
    if (el) el.innerHTML = journalListHtml(list.slice(0, 10), meId);
  }

  function renderPrimary(entries) {
    if (role === 'tractorist') return;
    const el = body.querySelector('#dash-primary');
    if (!el) return;
    const filtered = filters.primary ? entries.filter(filters.primary) : entries;

    if (role === 'storekeeper') {
      // Последнее показание по каждому типу: температура и влажность камер.
      const types = ['chamber_temperature', 'chamber_humidity'];
      const latest = types
        .map((t) => filtered.find((e) => e.type === t))
        .filter(Boolean);
      el.innerHTML = latest.length
        ? `<ul class="list">${latest.map(singleEntryHtml).join('')}</ul>`
        : '<div class="empty">Показаний по камерам пока нет.</div>';
      return;
    }

    el.innerHTML = journalListHtml(filtered.slice(0, 10), meId);
  }

  mountJournalForm(body, ctx, { idPrefix: 'dash', onSaved: reload });

  if (role === 'tractorist') {
    const tasks = await listMyTasks({ date: today });
    const el = body.querySelector('#dash-tasks');
    el.innerHTML = taskListHtml(tasks, ctx, { emptyText: 'На сегодня задач нет.', showTarget: false });
    mountTaskList(el, ctx, async () => {
      const fresh = await listMyTasks({ date: today });
      el.innerHTML = taskListHtml(fresh, ctx, { emptyText: 'На сегодня задач нет.', showTarget: false });
      mountTaskList(el, ctx, async () => renderOperator(body, ctx, role, meId));
    });
    body.querySelector('#dash-go-tasks').addEventListener('click', () => navigate('/tasks'));
  }

  body.querySelector('#dash-go-journal').addEventListener('click', () => navigate('/journal'));

  await reload();
}
