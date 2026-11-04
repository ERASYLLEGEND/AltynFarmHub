import { createJournalEntry, deleteJournalEntry, listJournal } from '../data.js';
import { describeError } from '../supabase.js';
import { journalType, journalTypes, roleLabel, isOutOfNorm } from '../roles.js';
import { esc, fmtDateTime, fmtDate, skeletonList, setBusy, toast, confirmDialog } from '../ui.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';

// ---------- Переиспользуемая форма добавления записи ----------
export function journalFormHtml(role, idPrefix = 'journal') {
  const types = journalTypes(role);
  return `
    <form id="${idPrefix}-form" novalidate>
      <div class="grid grid--2">
        <div class="field">
          <label for="${idPrefix}-type">${esc(t('journal.form.type'))}</label>
          <select class="select" id="${idPrefix}-type" name="type">
            ${types
              .map((t) => `<option value="${esc(t.key)}">${esc(t.label)}${t.unit ? ` (${esc(t.unit)})` : ''}</option>`)
              .join('')}
          </select>
          <div class="hint" id="${idPrefix}-hint"></div>
        </div>
        <div class="field" id="${idPrefix}-number-wrap">
          <label for="${idPrefix}-value">${esc(t('journal.form.value'))}</label>
          <input class="input" id="${idPrefix}-value" name="value" type="number" step="0.1" inputmode="decimal" />
        </div>
      </div>
      <div class="field" id="${idPrefix}-text-wrap" hidden>
        <label for="${idPrefix}-text">${esc(t('journal.form.text'))}</label>
        <textarea class="textarea" id="${idPrefix}-text" name="text" placeholder="${esc(t('journal.form.text_placeholder'))}"></textarea>
      </div>
      <p class="error-text" id="${idPrefix}-error" hidden></p>
      <button class="btn" type="submit">${icon('plus', 16)} ${esc(t('journal.form.add'))}</button>
    </form>`;
}

export function mountJournalForm(root, ctx, { idPrefix = 'journal', onSaved } = {}) {
  const form = root.querySelector(`#${idPrefix}-form`);
  if (!form) return;
  const typeSelect = root.querySelector(`#${idPrefix}-type`);
  const numberWrap = root.querySelector(`#${idPrefix}-number-wrap`);
  const textWrap = root.querySelector(`#${idPrefix}-text-wrap`);
  const valueInput = root.querySelector(`#${idPrefix}-value`);
  const textInput = root.querySelector(`#${idPrefix}-text`);
  const hintEl = root.querySelector(`#${idPrefix}-hint`);
  const errorEl = root.querySelector(`#${idPrefix}-error`);
  const role = ctx.profile.role;

  function syncType() {
    const t = journalType(role, typeSelect.value);
    const isNumber = t && t.kind === 'number';
    numberWrap.hidden = !isNumber;
    textWrap.hidden = isNumber;
    hintEl.textContent = t && t.hint ? t.hint : '';
    errorEl.hidden = true;
  }
  typeSelect.addEventListener('change', syncType);
  syncType();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    const type = typeSelect.value;
    const typeMeta = journalType(role, type);
    const isNumber = typeMeta && typeMeta.kind === 'number';

    const payload = { role, type };
    if (isNumber) {
      const raw = valueInput.value.trim();
      if (raw === '') {
        errorEl.textContent = t('journal.form.error_number_empty');
        errorEl.hidden = false;
        return;
      }
      payload.value = Number(raw);
      if (Number.isNaN(payload.value)) {
        errorEl.textContent = t('journal.form.error_number');
        errorEl.hidden = false;
        return;
      }
    } else {
      const raw = textInput.value.trim();
      if (!raw) {
        errorEl.textContent = t('journal.form.error_text');
        errorEl.hidden = false;
        return;
      }
      payload.text = raw;
    }

    const btn = form.querySelector('button[type="submit"]');
    setBusy(btn, true, t('journal.form.saving'));
    try {
      await createJournalEntry(payload);
      toast(t('journal.form.saved'), 'ok');
      valueInput.value = '';
      textInput.value = '';
      if (onSaved) await onSaved();
    } catch (err) {
      errorEl.textContent = describeError(err);
      errorEl.hidden = false;
    } finally {
      setBusy(btn, false);
    }
  });
}

// ---------- Отрисовка списка записей ----------
export function journalListHtml(entries, meId) {
  if (!entries.length) {
    return `<div class="empty">${esc(t('journal.list.empty'))}</div>`;
  }

  // Группировка по дате.
  const byDate = new Map();
  entries.forEach((e) => {
    const key = fmtDate(e.created_at);
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key).push(e);
  });

  return Array.from(byDate.entries())
    .map(([date, items]) => {
      const rows = items
        .map((e) => {
          const type = journalType(e.role, e.type) || { label: e.type, kind: e.value !== null ? 'number' : 'text' };
          const showValue = e.value !== null && e.value !== undefined;
          const out = isOutOfNorm(type, e.value);
          const valueText = showValue ? `${Number(e.value)}${type.unit ? ' ' + type.unit : ''}` : e.text || '';
          const author = e.author ? `${e.author.name}, ${roleLabel(e.author)}` : t('journal.list.author_unknown');
          const normText = type.min !== undefined || type.max !== undefined
            ? `${t('journal.list.norm')} ${type.min !== undefined ? type.min : '...'} - ${type.max !== undefined ? type.max : '...'}${type.unit ? ' ' + type.unit : ''}`
            : '';
          return `
            <li class="${out ? 'row--warn' : ''}">
              <div class="row">
                <div class="row__main">
                  <div class="row__title">
                    ${esc(type.label)}: ${esc(valueText)}
                    ${out ? `<span class="warn-note">${icon('warning', 14)} ${esc(t('journal.list.out_of_norm', { norm: normText }))}</span>` : ''}
                  </div>
                  <div class="row__meta">
                    <span>${esc(author)}</span>
                    <span>${esc(fmtDateTime(e.created_at))}</span>
                  </div>
                </div>
                ${e.author_id === meId ? `<button class="btn btn--ghost btn--icon js-journal-del" data-id="${esc(e.id)}" title="${esc(t('journal.list.delete_aria'))}">${icon('trash', 15)}</button>` : ''}
              </div>
            </li>`;
        })
        .join('');
      return `
        <div style="margin-bottom:16px">
          <h3 style="margin-bottom:6px">${esc(date)}</h3>
          <ul class="list">${rows}</ul>
        </div>`;
    })
    .join('');
}

// ---------- Страница журнала ----------
export const journalView = {
  title: 'nav.journal',
  render(ctx) {
    const role = ctx.profile.role;
    return `
      <div class="page-head">
        <div>
          <h1>${esc(t('journal.page.title', { role: roleLabel(ctx.profile) }))}</h1>
          <p class="page-head__sub">${esc(t('journal.page.sub'))}</p>
        </div>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">${esc(t('journal.page.new'))}</h2></div>
        ${journalFormHtml(role, 'jnl')}
      </div>

      <div class="card">
        <div class="card__head">
          <h2 class="card__title">${esc(t('journal.page.entries'))}</h2>
          <div class="inline">
            <input class="input" type="date" id="journal-from" style="width:auto" aria-label="${esc(t('journal.page.from_aria'))}" />
            <input class="input" type="date" id="journal-to" style="width:auto" aria-label="${esc(t('journal.page.to_aria'))}" />
            <button class="btn btn--ghost btn--sm" id="journal-reset">${esc(t('journal.page.reset'))}</button>
          </div>
        </div>
        <div id="journal-list">${skeletonList(4)}</div>
      </div>`;
  },
  async mount(root, ctx) {
    const listEl = root.querySelector('#journal-list');
    const fromEl = root.querySelector('#journal-from');
    const toEl = root.querySelector('#journal-to');

    async function load() {
      try {
        const from = fromEl.value ? new Date(fromEl.value + 'T00:00:00').toISOString() : null;
        const to = toEl.value ? new Date(toEl.value + 'T23:59:59').toISOString() : null;
        const entries = await listJournal({ from, to });
        listEl.innerHTML = journalListHtml(entries, ctx.profile.id);
        listEl.querySelectorAll('.js-journal-del').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const ok = await confirmDialog({
              title: t('journal.page.delete_title'),
              text: t('journal.page.delete_text'),
              confirmLabel: t('common.delete'),
              danger: true,
            });
            if (!ok) return;
            try {
              await deleteJournalEntry(btn.dataset.id);
              toast(t('journal.page.deleted'), 'ok');
              await load();
            } catch (err) {
              toast(describeError(err), 'error');
            }
          });
        });
      } catch (err) {
        listEl.innerHTML = `<div class="empty">${esc(describeError(err))}</div>`;
      }
    }

    mountJournalForm(root, ctx, { idPrefix: 'jnl', onSaved: load });

    fromEl.addEventListener('change', load);
    toEl.addEventListener('change', load);
    root.querySelector('#journal-reset').addEventListener('click', () => {
      fromEl.value = '';
      toEl.value = '';
      load();
    });

    await load();
    ctx.cleanups.push(() => {});
  },
};
