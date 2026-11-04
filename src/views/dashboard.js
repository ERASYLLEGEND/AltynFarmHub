import { listGroups, listIrrigation, listJournal, listMyTasks, listTasks, listWorkers } from '../data.js';
import { describeError } from '../supabase.js';
import { ROLES, isOutOfNorm, journalType, roleLabel, roleStart } from '../roles.js';
import { esc, fmtDate, fmtDateTime, skeletonList, toast, todayISO } from '../ui.js';
import { icon } from '../icons.js';
import { journalFormHtml, journalListHtml, mountJournalForm } from './journal.js';
import { mountTaskList, taskListHtml } from './tasks.js';
import { navigate } from '../router.js';
import { fmtNumber, t } from '../i18n.js';

// Заголовки карточек по ролям.
const RECENT_TITLE = {
  tractorist: 'dash.recent.tractorist',
  technologist: 'dash.recent.technologist',
  storekeeper: 'dash.recent.storekeeper',
  logistic: 'dash.recent.logistic',
  farmer: 'dash.recent.farmer',
};

const PRIMARY_TITLE = {
  technologist: 'dash.primary.technologist',
  storekeeper: 'dash.primary.storekeeper',
  logistic: 'dash.primary.logistic',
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
      <div class="card__head"><h2 class="card__title">${esc(t('dash.alerts_title'))}</h2></div>
      <ul class="list">${items.map((h) => `<li><div class="row__title">${esc(h)}</div></li>`).join('')}</ul>
    </div>`;
}

function singleEntryHtml(entry) {
  if (!entry) return `<div class="empty">${esc(t('dash.no_entries'))}</div>`;
  const type = journalType(entry.role, entry.type) || { label: entry.type, unit: '' };
  const out = isOutOfNorm(type, entry.value);
  const value = entry.value !== null && entry.value !== undefined ? `${Number(entry.value)}${type.unit ? ' ' + type.unit : ''}` : entry.text || '';
  return `
    <li class="${out ? 'row--warn' : ''}">
      <div class="row__main">
        <div class="row__title">${esc(type.label)}: ${esc(value)}
          ${out ? `<span class="warn-note">${icon('warning', 14)} ${esc(t('dash.out_of_norm'))}</span>` : ''}
        </div>
        <div class="row__meta">
          <span>${entry.author ? esc(entry.author.name) : ''}</span>
          <span>${esc(fmtDateTime(entry.created_at))}</span>
        </div>
      </div>
    </li>`;
}

export const dashboardView = {
  title: 'nav.home',
  render(ctx) {
    const role = ctx.profile.role;
    const isAdmin = !!ctx.profile.is_admin;
    const sub = isAdmin
      ? t('dash.admin_sub')
      : ROLES[role]
      ? roleStart(role)
      : t('dash.default_sub');
    return `
      <div class="page-head">
        <div>
          <h1>${esc(t('dash.greeting', { name: ctx.profile.name }))}</h1>
          <p class="page-head__sub">${esc(sub)}</p>
        </div>
        ${
          isAdmin
            ? ''
            : `<span class="pill pill--muted">${icon('user', 14)} ${esc(roleLabel(ctx.profile))}</span>`
        }
      </div>

      <div id="dash-alerts" hidden></div>
      <div id="dash-body">${skeletonList(3)}</div>

      <div class="card">
        <div class="card__head">
          <h2 class="card__title">${esc(t('irrigation.dash_title'))}</h2>
          <button class="btn btn--ghost btn--sm" id="dash-go-irrigation">${icon('droplet', 15)} ${esc(
      t('irrigation.all')
    )}</button>
        </div>
        <div id="dash-irrigation">${skeletonList(2)}</div>
      </div>`;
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

    await renderIrrigation(root);
  },
};

// ---------- Ближайшие поливы ----------
async function renderIrrigation(root) {
  const el = root.querySelector('#dash-irrigation');
  const btn = root.querySelector('#dash-go-irrigation');
  if (btn) btn.addEventListener('click', () => navigate('/irrigation'));
  if (!el) return;
  try {
    const plans = await listIrrigation({ limit: 120 });
    const now = Date.now();
    const upcoming = plans
      .filter((p) => p.status === 'planned' && new Date(p.planned_at).getTime() >= now)
      .slice(0, 5);
    if (!upcoming.length) {
      el.innerHTML = `<div class="empty">${esc(t('irrigation.dash_empty'))}</div>`;
      return;
    }
    el.innerHTML = `<ul class="list">${upcoming
      .map(
        (p) => `
      <li>
        <div class="row__main">
          <div class="row__title">${esc(p.field ? p.field.name : t('irrigation.no_field'))}</div>
          <div class="row__meta">
            <span>${esc(fmtDateTime(p.planned_at))}</span>
            <span>${esc(fmtNumber(Number(p.planned_liters) || 0, { maximumFractionDigits: 0 }))} ${esc(t('unit.l'))}</span>
            <span>${esc(p.assignee ? p.assignee.name : t('irrigation.no_assignee'))}</span>
          </div>
        </div>
      </li>`
      )
      .join('')}</ul>`;
  } catch (err) {
    el.innerHTML = `<div class="empty">${esc(describeError(err))}</div>`;
  }
}

// ---------- Фермер: сводка команды ----------
async function renderFarmer(body, ctx, alerts) {
  const today = todayISO();
  const [tasks, groups, workers] = await Promise.all([listTasks({ date: today }), listGroups(), listWorkers()]);
  const done = tasks.filter((t) => t.done).length;
  const overdue = tasks.filter((t) => !t.done && t.due_date && t.due_date < today).length;
  setAlerts(alerts, overdue ? [t('dash.overdue_count', { count: overdue })] : []);

  body.innerHTML = `
    <div class="stats">
      <div class="card"><div class="stat"><span class="stat__value">${tasks.length}</span><span class="stat__label">${esc(t('dash.stat.tasks_today'))}</span></div></div>
      <div class="card"><div class="stat"><span class="stat__value">${done}</span><span class="stat__label">${esc(t('dash.stat.done'))}</span></div></div>
      <div class="card"><div class="stat"><span class="stat__value">${groups.length}</span><span class="stat__label">${esc(t('dash.stat.groups'))}</span></div></div>
      <div class="card"><div class="stat"><span class="stat__value">${workers.length}</span><span class="stat__label">${esc(t('dash.stat.workers'))}</span></div></div>
    </div>

    <div class="card">
      <div class="card__head">
        <h2 class="card__title">${esc(t('dash.summary_title', { date: fmtDate(today) }))}</h2>
        <div class="inline">
          <button class="btn btn--ghost btn--sm" id="dash-go-tasks">${icon('clipboard', 15)} ${esc(t('dash.all_tasks'))}</button>
          <button class="btn btn--ghost btn--sm" id="dash-go-groups">${icon('users', 15)} ${esc(t('dash.groups_btn'))}</button>
        </div>
      </div>
      ${overdue ? `<p class="warn-note">${icon('warning', 14)} ${esc(t('dash.overdue_count', { count: overdue }))}</p>` : ''}
      <div id="dash-tasks">${taskListHtml(tasks, ctx, { emptyText: t('dash.no_tasks_today') })}</div>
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
          <h2 class="card__title">${esc(t('dash.tasks_today_title'))}</h2>
          <button class="btn btn--ghost btn--sm" id="dash-go-tasks">${icon('clipboard', 15)} ${esc(t('dash.all_tasks'))}</button>
        </div>
        <div id="dash-tasks">${skeletonList(3)}</div>
      </div>`;
  } else {
    primaryBlock = `
      <div class="card">
        <div class="card__head"><h2 class="card__title">${esc(t(PRIMARY_TITLE[role] || 'dash.summary'))}</h2></div>
        <div id="dash-primary">${skeletonList(3)}</div>
      </div>`;
  }

  body.innerHTML = `
    ${primaryBlock}
    <div class="card">
      <div class="card__head">
        <h2 class="card__title">${esc(t('dash.new_entry', { title: t(RECENT_TITLE[role] || 'dash.journal_word') }))}</h2>
        <button class="btn btn--ghost btn--sm" id="dash-go-journal">${icon('notebook', 15)} ${esc(t('dash.all_journal'))}</button>
      </div>
      ${journalFormHtml(role, 'dash')}
    </div>
    <div class="card">
      <div class="card__head"><h2 class="card__title">${esc(t('dash.recent_entries'))}</h2></div>
      <div id="dash-recent">${skeletonList(3)}</div>
    </div>`;

  const reload = async () => {
    const entries = await listJournal({ limit: 60 });
    const outOfNorm = entries.filter((e) => isOutOfNorm(journalType(e.role, e.type), e.value)).length;
    setAlerts(alerts, outOfNorm ? [t('dash.norm_alerts', { count: outOfNorm })] : []);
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
        : `<div class="empty">${esc(t('dash.no_chamber_readings'))}</div>`;
      return;
    }

    el.innerHTML = journalListHtml(filtered.slice(0, 10), meId);
  }

  mountJournalForm(body, ctx, { idPrefix: 'dash', onSaved: reload });

  if (role === 'tractorist') {
    const tasks = await listMyTasks({ date: today });
    const el = body.querySelector('#dash-tasks');
    el.innerHTML = taskListHtml(tasks, ctx, { emptyText: t('dash.no_tasks_today'), showTarget: false });
    mountTaskList(el, ctx, async () => {
      const fresh = await listMyTasks({ date: today });
      el.innerHTML = taskListHtml(fresh, ctx, { emptyText: t('dash.no_tasks_today'), showTarget: false });
      mountTaskList(el, ctx, async () => renderOperator(body, ctx, role, meId));
    });
    body.querySelector('#dash-go-tasks').addEventListener('click', () => navigate('/tasks'));
  }

  body.querySelector('#dash-go-journal').addEventListener('click', () => navigate('/journal'));

  await reload();
}
