// Документы команды: загрузка файлов в приватный бакет, фильтр по категории,
// поиск по названию, временные ссылки и напоминания о сроке действия.

import {
  checkDocumentExpiry,
  createDocument,
  deleteDocument,
  getMyTeamId,
  listDocuments,
  listFields,
} from '../data.js';
import { describeError } from '../supabase.js';
import { esc, confirmDialog, fmtDate, setBusy, skeletonList, toast } from '../ui.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { DOC_CATEGORIES, docCategoryLabel, expiryState } from '../fields.js';
import { DOCUMENTS_BUCKET, randomId, removeFile, signedUrl, uploadFile } from '../storage.js';

const MAX_BYTES = 10 * 1024 * 1024;

function fileExt(name) {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i).toLowerCase().replace(/[^a-z0-9.]/g, '') : '';
}

function humanSize(bytes) {
  const size = Number(bytes) || 0;
  if (size >= 1024 * 1024) return `${Math.round((size / (1024 * 1024)) * 10) / 10} ${t('documents.mb')}`;
  if (size >= 1024) return `${Math.round(size / 1024)} ${t('documents.kb')}`;
  return `${size} ${t('documents.b')}`;
}

// Плашка срока действия: жёлтая за 30 дней, красная за 7 дней и после истечения.
function expiryBadge(expiresAt) {
  const state = expiryState(expiresAt);
  if (!state) {
    return expiresAt
      ? `<span class="pill pill--muted">${icon('calendar', 13)} ${esc(t('documents.expires_on', { date: fmtDate(expiresAt) }))}</span>`
      : '';
  }
  if (state.level === 'expired') {
    return `<span class="pill pill--danger">${icon('warning', 13)} ${esc(t('documents.expired'))}</span>`;
  }
  const cls = state.level === 'soon' ? 'pill--danger' : 'pill--gold';
  return `<span class="pill ${cls}">${icon('warning', 13)} ${esc(
    t('documents.expires_in', { count: state.days })
  )}</span>`;
}

function docRowHtml(doc, ctx) {
  const canDelete = ctx.profile.role === 'farmer' || ctx.isAdmin || doc.uploaded_by === ctx.profile.id;
  const badge = expiryBadge(doc.expires_at);
  return `
    <li>
      <div class="row">
        <span class="doc-icon">${icon('file', 18)}</span>
        <div class="row__main">
          <div class="row__title">${esc(doc.name)}</div>
          <div class="row__meta">
            <span>${esc(docCategoryLabel(doc.category))}</span>
            ${doc.field ? `<span>${esc(doc.field.name)}</span>` : ''}
            <span>${esc(fmtDate(doc.created_at))}</span>
            ${doc.uploader ? `<span>${esc(doc.uploader.name)}</span>` : ''}
            ${doc.file_size ? `<span>${esc(humanSize(doc.file_size))}</span>` : ''}
          </div>
          ${badge ? `<div class="row__meta">${badge}</div>` : ''}
          <div class="inline">
            <button class="btn btn--ghost btn--sm js-doc-open" data-id="${esc(doc.id)}" type="button">${icon(
    'file',
    15
  )} ${esc(t('documents.open'))}</button>
            <button class="btn btn--ghost btn--sm js-doc-dl" data-id="${esc(doc.id)}" type="button">${icon(
    'download',
    15
  )} ${esc(t('documents.download'))}</button>
            ${
              canDelete
                ? `<button class="btn btn--danger btn--sm js-doc-del" data-id="${esc(doc.id)}" type="button">${icon(
                    'trash',
                    15
                  )} ${esc(t('common.delete'))}</button>`
                : ''
            }
          </div>
        </div>
      </div>
    </li>`;
}

function categoryOptions(ctx, { withAll = false } = {}) {
  const isFarmer = ctx.profile.role === 'farmer' || ctx.isAdmin;
  const keys = DOC_CATEGORIES.filter((c) => c !== 'contract' || isFarmer);
  const head = withAll ? `<option value="">${esc(t('documents.filter_all'))}</option>` : '';
  return head + keys.map((c) => `<option value="${c}">${esc(docCategoryLabel(c))}</option>`).join('');
}

export const documentsView = {
  title: 'nav.documents',
  render(ctx) {
    const isFarmer = ctx.profile.role === 'farmer' || ctx.isAdmin;
    return `
      <div class="page-head">
        <div>
          <h1>${esc(t('documents.page_title'))}</h1>
          <p class="page-head__sub">${esc(t('documents.sub'))}</p>
        </div>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">${esc(t('documents.new'))}</h2></div>
        <form id="doc-form" novalidate>
          <div class="grid grid--2">
            <div class="field">
              <label for="doc-name">${esc(t('documents.name'))}</label>
              <input class="input" id="doc-name" type="text" maxlength="120" />
            </div>
            <div class="field">
              <label for="doc-category">${esc(t('documents.category'))}</label>
              <select class="select" id="doc-category">${categoryOptions(ctx)}</select>
            </div>
            <div class="field">
              <label for="doc-expires">${esc(t('documents.expires'))}</label>
              <input class="input" id="doc-expires" type="date" />
            </div>
            <div class="field">
              <label for="doc-field">${esc(t('documents.field'))}</label>
              <select class="select" id="doc-field"></select>
            </div>
          </div>
          <div class="field">
            <label for="doc-file">${esc(t('documents.file'))}</label>
            <input class="input" id="doc-file" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.txt" />
            <p class="hint">${esc(t('documents.file_hint'))}</p>
          </div>
          ${isFarmer ? '' : `<p class="muted">${esc(t('documents.contract_note'))}</p>`}
          <p class="error-text" id="doc-error" hidden></p>
          <button class="btn" type="submit">${icon('plus', 16)} ${esc(t('documents.upload'))}</button>
        </form>
      </div>

      <div class="card">
        <div class="card__head">
          <h2 class="card__title">${esc(t('documents.list'))}</h2>
          <div class="inline">
            <input class="input" id="doc-search" type="search" placeholder="${esc(t('documents.search'))}" aria-label="${esc(
      t('documents.search')
    )}" style="width:auto" />
            <select class="select" id="doc-filter" aria-label="${esc(t('documents.category'))}">${categoryOptions(
      ctx,
      { withAll: true }
    )}</select>
          </div>
        </div>
        <div id="doc-list">${skeletonList(4)}</div>
      </div>`;
  },

  async mount(root, ctx) {
    const listEl = root.querySelector('#doc-list');
    const form = root.querySelector('#doc-form');
    const errorEl = root.querySelector('#doc-error');
    const fieldSelect = root.querySelector('#doc-field');
    const searchEl = root.querySelector('#doc-search');
    const filterEl = root.querySelector('#doc-filter');

    let docs = [];
    let fields = [];
    let teamId = null;

    try {
      [fields, teamId] = await Promise.all([listFields(), getMyTeamId()]);
    } catch (err) {
      toast(describeError(err), 'error');
    }

    fieldSelect.innerHTML =
      `<option value="">${esc(t('documents.field_none'))}</option>` +
      fields.map((f) => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('');

    // Напоминания о сроках: идемпотентно на стороне базы.
    checkDocumentExpiry().catch(() => {});

    async function load() {
      try {
        docs = await listDocuments();
      } catch (err) {
        listEl.innerHTML = `<div class="empty">${esc(describeError(err))}</div>`;
        return;
      }
      render();
    }

    function filtered() {
      const q = searchEl.value.trim().toLowerCase();
      const cat = filterEl.value;
      return docs.filter((d) => {
        if (cat && d.category !== cat) return false;
        if (q && !String(d.name).toLowerCase().includes(q)) return false;
        return true;
      });
    }

    function render() {
      const items = filtered();
      if (!items.length) {
        listEl.innerHTML = `<div class="empty">${esc(docs.length ? t('documents.not_found') : t('documents.empty'))}</div>`;
        return;
      }
      listEl.innerHTML = `<ul class="list">${items.map((d) => docRowHtml(d, ctx)).join('')}</ul>`;
      wireRows();
    }

    async function openDoc(doc, download) {
      try {
        const url = download
          ? await signedUrl(DOCUMENTS_BUCKET, doc.file_path, 3600, { download: doc.name })
          : await signedUrl(DOCUMENTS_BUCKET, doc.file_path, 3600);
        if (!url) {
          toast(t('documents.link_error'), 'error');
          return;
        }
        window.open(url, '_blank', 'noopener');
      } catch (err) {
        toast(describeError(err), 'error');
      }
    }

    function wireRows() {
      listEl.querySelectorAll('.js-doc-open').forEach((btn) => {
        btn.addEventListener('click', () => {
          const doc = docs.find((d) => d.id === btn.dataset.id);
          if (doc) openDoc(doc, false);
        });
      });

      listEl.querySelectorAll('.js-doc-dl').forEach((btn) => {
        btn.addEventListener('click', () => {
          const doc = docs.find((d) => d.id === btn.dataset.id);
          if (doc) openDoc(doc, true);
        });
      });

      listEl.querySelectorAll('.js-doc-del').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const doc = docs.find((d) => d.id === btn.dataset.id);
          const ok = await confirmDialog({
            title: t('documents.delete_title'),
            text: t('documents.delete_text', { name: doc ? doc.name : '' }),
            confirmLabel: t('common.delete'),
            danger: true,
          });
          if (!ok) return;
          try {
            if (doc && doc.file_path) {
              try {
                await removeFile(DOCUMENTS_BUCKET, doc.file_path);
              } catch (err) {
                /* файл мог быть уже удалён */
              }
            }
            await deleteDocument(btn.dataset.id);
            toast(t('documents.deleted'), 'ok');
            await load();
          } catch (err) {
            toast(describeError(err), 'error');
          }
        });
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorEl.hidden = true;

      const name = root.querySelector('#doc-name').value.trim();
      const category = root.querySelector('#doc-category').value;
      const expires = root.querySelector('#doc-expires').value || null;
      const fieldId = fieldSelect.value || null;
      const file = root.querySelector('#doc-file').files && root.querySelector('#doc-file').files[0];

      if (!name) {
        errorEl.textContent = t('documents.error_name');
        errorEl.hidden = false;
        return;
      }
      if (!file) {
        errorEl.textContent = t('documents.error_file');
        errorEl.hidden = false;
        return;
      }
      if (file.size > MAX_BYTES) {
        errorEl.textContent = t('documents.error_size');
        errorEl.hidden = false;
        return;
      }
      if (!teamId) {
        errorEl.textContent = t('error.generic');
        errorEl.hidden = false;
        return;
      }

      const folder = category === 'contract' ? 'contracts' : 'files';
      const path = `${teamId}/${folder}/${randomId()}${fileExt(file.name)}`;

      const btn = form.querySelector('button[type="submit"]');
      setBusy(btn, true, t('documents.uploading'));
      try {
        await uploadFile(DOCUMENTS_BUCKET, path, file);
        await createDocument({
          name,
          category,
          expires_at: expires,
          field_id: fieldId,
          file_path: path,
          file_size: file.size,
          mime_type: file.type || null,
        });
        toast(t('documents.uploaded'), 'ok');
        form.reset();
        fieldSelect.value = '';
        await load();
      } catch (err) {
        errorEl.textContent = describeError(err);
        errorEl.hidden = false;
      } finally {
        setBusy(btn, false);
      }
    });

    searchEl.addEventListener('input', render);
    filterEl.addEventListener('change', render);

    await load();
  },
};
