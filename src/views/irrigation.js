// График полива: список и недельный вид, сводка расхода воды по полям
// и подсказка по погоде через бесплатный Open-Meteo (без ключа).

import centroid from '@turf/centroid';

import {
  completeIrrigation,
  createIrrigationPlan,
  deleteIrrigationPlan,
  listFields,
  listIrrigation,
  listWorkers,
} from '../data.js';
import { describeError } from '../supabase.js';
import { esc, confirmDialog, fmtDate, fmtDateTime, fmtTime, setBusy, showModal, skeletonList, toast } from '../ui.js';
import { icon } from '../icons.js';
import { fmtNumber, locale, t } from '../i18n.js';
import { irrigationMethodLabel } from '../fields.js';

const DEFAULT_POINT = { lat: 54.75, lng: 69.13 };
const RAIN_MM = 2; // Порог осадков, при котором показываем подсказку о переносе.

const pad = (n) => String(n).padStart(2, '0');

function dateKey(value) {
  const d = new Date(value);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function startOfDay(value) {
  const d = value instanceof Date ? new Date(value) : new Date(value);
  d.setHours(0, 0, 0, 0);
  return d;
}

function defaultPlannedAt() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(6, 0, 0, 0);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function liters(value) {
  return fmtNumber(Number(value) || 0, { maximumFractionDigits: 0 });
}

function isOverdue(plan) {
  return plan.status === 'planned' && new Date(plan.planned_at).getTime() < Date.now();
}

function weekday(value) {
  try {
    return new Intl.DateTimeFormat(locale(), { weekday: 'short' }).format(new Date(value));
  } catch (err) {
    return '';
  }
}

// Точка для погодного запроса: центроид первого поля с контуром.
function weatherPoint(fields) {
  for (const f of fields) {
    if (!f.geometry) continue;
    try {
      const c = centroid({ type: 'Feature', properties: {}, geometry: f.geometry });
      return { lat: c.geometry.coordinates[1], lng: c.geometry.coordinates[0] };
    } catch (err) {
      /* некорректная геометрия пропускается */
    }
  }
  return DEFAULT_POINT;
}

// Прогноз осадков по дням. Ошибки не критичны: подсказка просто не показывается.
async function fetchRain(point) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${point.lat}&longitude=${point.lng}` +
    '&daily=precipitation_sum&forecast_days=16&timezone=auto';
  const res = await fetch(url);
  if (!res.ok) throw new Error('weather');
  const data = await res.json();
  const days = (data.daily && data.daily.time) || [];
  const sums = (data.daily && data.daily.precipitation_sum) || [];
  const out = {};
  days.forEach((day, i) => {
    out[day] = sums[i];
  });
  return out;
}

function rainHint(plan, rain) {
  if (!rain || plan.status === 'done') return '';
  const key = dateKey(plan.planned_at);
  const value = rain[key];
  if (value === undefined || value === null || Number(value) < RAIN_MM) return '';
  return `<p class="warn-note">${icon('droplet', 14)} ${esc(t('irrigation.rain_hint'))}</p>`;
}

function canComplete(plan, ctx) {
  return plan.status === 'planned' && (ctx.profile.role === 'farmer' || ctx.isAdmin || plan.assignee_id === ctx.profile.id);
}

function canManage(plan, ctx) {
  return ctx.profile.role === 'farmer' || ctx.isAdmin || plan.created_by === ctx.profile.id;
}

function planRowHtml(plan, ctx, rain) {
  const overdue = isOverdue(plan);
  const done = plan.status === 'done';
  const overrun = done && plan.actual_liters != null && Number(plan.actual_liters) > Number(plan.planned_liters);
  const actions = `
    <div class="inline">
      ${
        canComplete(plan, ctx)
          ? `<button class="btn btn--sm js-irr-complete" data-id="${esc(plan.id)}" type="button">${icon('check', 15)} ${esc(
              t('irrigation.complete')
            )}</button>`
          : ''
      }
      ${
        canManage(plan, ctx)
          ? `<button class="btn btn--ghost btn--sm js-irr-del" data-id="${esc(plan.id)}" type="button">${icon(
              'trash',
              15
            )} ${esc(t('common.delete'))}</button>`
          : ''
      }
    </div>`;

  return `
    <li class="${overdue ? 'row--warn' : ''}">
      <div class="row">
        <div class="row__main">
          <div class="row__title${done ? ' is-done' : ''}">${esc(plan.field ? plan.field.name : t('irrigation.no_field'))}</div>
          <div class="row__meta">
            <span>${esc(fmtDateTime(plan.planned_at))}</span>
            <span>${esc(irrigationMethodLabel(plan.method))}</span>
            <span>${esc(t('irrigation.plan_amount', { value: liters(plan.planned_liters) }))}</span>
            ${
              done
                ? `<span>${esc(t('irrigation.fact_amount', { value: liters(plan.actual_liters) }))}</span>`
                : ''
            }
          </div>
          <div class="row__meta">
            <span>${esc(plan.assignee ? plan.assignee.name : t('irrigation.no_assignee'))}</span>
            ${overdue ? `<span class="warn-note">${icon('warning', 13)} ${esc(t('irrigation.overdue'))}</span>` : ''}
            ${overrun ? `<span class="warn-note">${esc(t('irrigation.overrun'))}</span>` : ''}
          </div>
          ${rainHint(plan, rain)}
          ${done || canComplete(plan, ctx) || canManage(plan, ctx) ? actions : ''}
        </div>
        ${
          done
            ? `<span class="pill pill--muted">${esc(t('irrigation.status.done'))}</span>`
            : overdue
            ? `<span class="pill pill--danger">${esc(t('irrigation.status.planned'))}</span>`
            : `<span class="pill">${esc(t('irrigation.status.planned'))}</span>`
        }
      </div>
    </li>`;
}

function weekItemHtml(plan) {
  const overdue = isOverdue(plan);
  const done = plan.status === 'done';
  return `
    <li class="${overdue ? 'row--warn' : ''}">
      <div class="row__main">
        <div class="row__title${done ? ' is-done' : ''}">${esc(fmtTime(plan.planned_at))} · ${esc(
    plan.field ? plan.field.name : t('irrigation.no_field')
  )}</div>
        <div class="row__meta">
          <span>${esc(liters(plan.planned_liters))} ${esc(t('unit.l'))}</span>
          ${overdue ? `<span class="warn-note">${esc(t('irrigation.overdue'))}</span>` : ''}
        </div>
      </div>
    </li>`;
}

function weekHtml(plans) {
  const base = startOfDay(new Date());
  const days = [];
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    days.push(d);
  }
  return `<div class="week">${days
    .map((d) => {
      const key = dateKey(d);
      const dayPlans = plans.filter((p) => dateKey(p.planned_at) === key);
      return `
        <div class="week__day">
          <div class="week__head"><span>${esc(fmtDate(d))}</span><span class="muted">${esc(weekday(d))}</span></div>
          ${
            dayPlans.length
              ? `<ul class="list">${dayPlans.map(weekItemHtml).join('')}</ul>`
              : `<div class="muted">${esc(t('irrigation.day_empty'))}</div>`
          }
        </div>`;
    })
    .join('')}</div>`;
}

function summaryHtml(plans) {
  const byField = new Map();
  plans.forEach((p) => {
    const id = p.field_id || 'none';
    if (!byField.has(id)) {
      byField.set(id, {
        name: p.field ? p.field.name : t('irrigation.no_field'),
        color: p.field ? p.field.color : null,
        planned: 0,
        actual: 0,
      });
    }
    const row = byField.get(id);
    row.planned += Number(p.planned_liters) || 0;
    if (p.status === 'done' && p.actual_liters != null) row.actual += Number(p.actual_liters);
  });

  const rows = [...byField.values()].filter((r) => r.planned > 0 || r.actual > 0);
  if (!rows.length) return `<div class="empty">${esc(t('irrigation.summary_empty'))}</div>`;

  return `<ul class="list">${rows
    .map((r) => {
      const overrun = r.actual > r.planned && r.planned > 0;
      return `
        <li>
          <div class="row">
            <span class="legend__swatch" style="background:${esc(r.color || 'transparent')}"></span>
            <div class="row__main">
              <div class="row__title">${esc(r.name)}</div>
              <div class="row__meta">
                <span>${esc(t('irrigation.summary_planned'))}: ${esc(liters(r.planned))} ${esc(t('unit.l'))}</span>
                <span>${esc(t('irrigation.summary_actual'))}: ${esc(liters(r.actual))} ${esc(t('unit.l'))}</span>
              </div>
            </div>
            ${
              overrun
                ? `<span class="pill pill--danger">${esc(t('irrigation.overrun'))}</span>`
                : `<span class="pill pill--muted">${esc(t('irrigation.within_plan'))}</span>`
            }
          </div>
        </li>`;
    })
    .join('')}</ul>`;
}

// ---------- Модальное окно отметки «Выполнено» ----------
function openCompleteModal(plan, onDone) {
  showModal({
    title: t('irrigation.complete_title'),
    body: `
      <p class="muted">${esc(t('irrigation.planned_hint', { value: liters(plan.planned_liters) }))}</p>
      <div class="field">
        <label for="irr-actual">${esc(t('irrigation.actual_liters'))}</label>
        <input class="input" id="irr-actual" type="number" min="0" step="1" value="${esc(
          plan.planned_liters != null ? Math.round(Number(plan.planned_liters)) : ''
        )}" />
      </div>
      <p class="error-text" id="irr-actual-error" hidden></p>`,
    actions: [
      { label: t('common.cancel'), className: 'btn--ghost' },
      {
        label: t('irrigation.complete'),
        className: 'btn',
        closeOnClick: false,
        onClick: async ({ close, modal }) => {
          const input = modal.querySelector('#irr-actual');
          const errorEl = modal.querySelector('#irr-actual-error');
          const raw = input.value.trim();
          const value = Number(raw);
          if (raw === '' || Number.isNaN(value) || value < 0) {
            errorEl.textContent = t('irrigation.error_liters');
            errorEl.hidden = false;
            return false;
          }
          const btn = modal.querySelector('.modal__actions .btn:last-child');
          setBusy(btn, true, t('common.wait'));
          try {
            await completeIrrigation(plan.id, value);
            toast(t('irrigation.completed'), 'ok');
            close();
            await onDone();
          } catch (err) {
            errorEl.textContent = describeError(err);
            errorEl.hidden = false;
            setBusy(btn, false);
            return false;
          }
          return false;
        },
      },
    ],
  });
}

export const irrigationView = {
  title: 'nav.irrigation',
  render(ctx) {
    const canCreate = ctx.profile.role === 'farmer' || ctx.isAdmin;
    return `
      <div class="page-head">
        <div>
          <h1>${esc(t('irrigation.page_title'))}</h1>
          <p class="page-head__sub">${esc(t('irrigation.sub'))}</p>
        </div>
      </div>

      ${
        canCreate
          ? `<div class="card">
               <div class="card__head"><h2 class="card__title">${esc(t('irrigation.new'))}</h2></div>
               <form id="irr-form" novalidate>
                 <div class="grid grid--3">
                   <div class="field">
                     <label for="irr-field">${esc(t('irrigation.field'))}</label>
                     <select class="select" id="irr-field"></select>
                   </div>
                   <div class="field">
                     <label for="irr-when">${esc(t('irrigation.planned_at'))}</label>
                     <input class="input" id="irr-when" type="datetime-local" value="${esc(defaultPlannedAt())}" />
                   </div>
                   <div class="field">
                     <label for="irr-liters">${esc(t('irrigation.planned_liters'))}</label>
                     <input class="input" id="irr-liters" type="number" min="1" step="1" />
                   </div>
                   <div class="field">
                     <label for="irr-method">${esc(t('irrigation.method'))}</label>
                     <select class="select" id="irr-method"></select>
                   </div>
                   <div class="field">
                     <label for="irr-assignee">${esc(t('irrigation.assignee'))}</label>
                     <select class="select" id="irr-assignee"></select>
                   </div>
                 </div>
                 <p class="error-text" id="irr-error" hidden></p>
                 <button class="btn" type="submit">${icon('plus', 16)} ${esc(t('irrigation.create'))}</button>
               </form>
             </div>`
          : ''
      }

      <div class="card">
        <div class="card__head"><h2 class="card__title">${esc(t('irrigation.summary_title'))}</h2></div>
        <div id="irr-summary">${skeletonList(2)}</div>
      </div>

      <div class="card">
        <div class="card__head">
          <h2 class="card__title">${esc(t('irrigation.schedule_title'))}</h2>
          <div class="view-switch" role="group" aria-label="${esc(t('irrigation.view_label'))}">
            <button class="view-switch__btn is-active" data-view="list" type="button">${esc(t('irrigation.view.list'))}</button>
            <button class="view-switch__btn" data-view="week" type="button">${esc(t('irrigation.view.week'))}</button>
          </div>
        </div>
        <div id="irr-schedule">${skeletonList(4)}</div>
      </div>`;
  },

  async mount(root, ctx) {
    const scheduleEl = root.querySelector('#irr-schedule');
    const summaryEl = root.querySelector('#irr-summary');
    const canCreate = ctx.profile.role === 'farmer' || ctx.isAdmin;

    let plans = [];
    let fields = [];
    let workers = [];
    let rain = null;
    let view = 'list';

    async function load() {
      try {
        [plans, fields, workers] = await Promise.all([listIrrigation(), listFields(), listWorkers()]);
      } catch (err) {
        scheduleEl.innerHTML = `<div class="empty">${esc(describeError(err))}</div>`;
        summaryEl.innerHTML = '';
        return;
      }
      render();
    }

    async function loadWeather() {
      try {
        rain = await fetchRain(weatherPoint(fields));
      } catch (err) {
        rain = null;
      }
      renderSchedule();
    }

    function renderSchedule() {
      if (!plans.length) {
        scheduleEl.innerHTML = `<div class="empty">${esc(t('irrigation.list_empty'))}</div>`;
        return;
      }
      scheduleEl.innerHTML = view === 'week' ? weekHtml(plans) : `<ul class="list">${plans
        .map((p) => planRowHtml(p, ctx, rain))
        .join('')}</ul>`;
      wireActions();
    }

    function render() {
      summaryEl.innerHTML = summaryHtml(plans);
      renderSchedule();
      fillForm();
    }

    function wireActions() {
      scheduleEl.querySelectorAll('.js-irr-complete').forEach((btn) => {
        btn.addEventListener('click', () => {
          const plan = plans.find((p) => p.id === btn.dataset.id);
          if (plan) openCompleteModal(plan, load);
        });
      });

      scheduleEl.querySelectorAll('.js-irr-del').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: t('irrigation.delete_title'),
            text: t('irrigation.delete_text'),
            confirmLabel: t('common.delete'),
            danger: true,
          });
          if (!ok) return;
          try {
            await deleteIrrigationPlan(btn.dataset.id);
            toast(t('irrigation.deleted'), 'ok');
            await load();
          } catch (err) {
            toast(describeError(err), 'error');
          }
        });
      });
    }

    // Заполняем списки формы: поля, способы полива, исполнители.
    function fillForm() {
      const fieldSelect = root.querySelector('#irr-field');
      const methodSelect = root.querySelector('#irr-method');
      const assigneeSelect = root.querySelector('#irr-assignee');
      if (!fieldSelect) return;

      fieldSelect.innerHTML = fields.length
        ? fields.map((f) => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('')
        : `<option value="">${esc(t('irrigation.no_fields'))}</option>`;

      methodSelect.innerHTML = ['sprinkler', 'drip', 'flood', 'other']
        .map((m) => `<option value="${m}">${esc(irrigationMethodLabel(m))}</option>`)
        .join('');

      assigneeSelect.innerHTML =
        `<option value="">${esc(t('irrigation.no_assignee'))}</option>` +
        workers.map((w) => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join('');

      const submitBtn = root.querySelector('#irr-form button[type="submit"]');
      if (submitBtn) submitBtn.disabled = !fields.length;
    }

    if (canCreate) {
      const form = root.querySelector('#irr-form');
      const errorEl = root.querySelector('#irr-error');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errorEl.hidden = true;

        const fieldId = root.querySelector('#irr-field').value;
        const when = root.querySelector('#irr-when').value;
        const litersRaw = root.querySelector('#irr-liters').value.trim();
        const planned = Number(litersRaw);

        if (!fieldId) {
          errorEl.textContent = t('irrigation.error_field');
          errorEl.hidden = false;
          return;
        }
        if (!when) {
          errorEl.textContent = t('irrigation.error_date');
          errorEl.hidden = false;
          return;
        }
        if (litersRaw === '' || Number.isNaN(planned) || planned <= 0) {
          errorEl.textContent = t('irrigation.error_liters');
          errorEl.hidden = false;
          return;
        }

        const payload = {
          field_id: fieldId,
          planned_at: new Date(when).toISOString(),
          planned_liters: planned,
          method: root.querySelector('#irr-method').value,
          assignee_id: root.querySelector('#irr-assignee').value || null,
        };

        const btn = form.querySelector('button[type="submit"]');
        setBusy(btn, true, t('irrigation.saving'));
        try {
          await createIrrigationPlan(payload);
          toast(t('irrigation.created'), 'ok');
          root.querySelector('#irr-liters').value = '';
          await load();
        } catch (err) {
          errorEl.textContent = describeError(err);
          errorEl.hidden = false;
        } finally {
          setBusy(btn, false);
          fillForm();
        }
      });
    }

    root.querySelectorAll('.view-switch__btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        view = btn.dataset.view;
        root.querySelectorAll('.view-switch__btn').forEach((b) => b.classList.toggle('is-active', b === btn));
        renderSchedule();
      });
    });

    await load();
    loadWeather();
  },
};
