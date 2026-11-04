// Общие утилиты интерфейса.

import { t, locale } from './i18n.js';

export function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const pad = (n) => String(n).padStart(2, '0');

export function fmtDate(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  try {
    return new Intl.DateTimeFormat(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
  } catch (err) {
    return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  }
}

export function fmtTime(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  } catch (err) {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
}

export function fmtDateTime(value) {
  if (!value) return '';
  return `${fmtDate(value)} ${fmtTime(value)}`;
}

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function relativeLabel(value) {
  if (!value) return '';
  const d = new Date(value);
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return t('time.just_now');
  if (mins < 60) return t('time.min_ago', { count: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t('time.hour_ago', { count: hours });
  return fmtDate(d);
}

// ---------- Тосты ----------
function toastRoot() {
  let root = document.querySelector('.toasts');
  if (!root) {
    root = document.createElement('div');
    root.className = 'toasts';
    document.body.appendChild(root);
  }
  return root;
}

export function toast(message, type = 'info', timeout = 4200) {
  const node = document.createElement('div');
  node.className = `toast toast--${type}`;
  node.textContent = message;
  toastRoot().appendChild(node);
  setTimeout(() => node.remove(), timeout);
}

// ---------- Модальное окно ----------
export function showModal({ title, body, actions = [], onMount }) {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3>
      <div class="modal__body">${body}</div>
      <div class="modal__actions"></div>
    </div>`;
  const actionsEl = back.querySelector('.modal__actions');

  function close() {
    back.remove();
    document.removeEventListener('keydown', onKey);
  }
  function onKey(e) {
    if (e.key === 'Escape') close();
  }

  actions.forEach((action) => {
    const btn = document.createElement('button');
    btn.className = `btn ${action.className || 'btn--ghost'}`;
    btn.textContent = action.label;
    btn.addEventListener('click', async () => {
      if (action.onClick) {
        const keep = await action.onClick({ close, modal: back });
        if (keep === false) return;
      }
      if (action.closeOnClick !== false) close();
    });
    actionsEl.appendChild(btn);
  });

  back.addEventListener('click', (e) => {
    if (e.target === back) close();
  });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(back);
  if (onMount) onMount(back);
  return { close, root: back };
}

export function confirmDialog({ title, text, confirmLabel = t('common.confirm'), danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const { close } = showModal({
      title,
      body: `<p>${esc(text)}</p>`,
      actions: [
        { label: t('common.cancel'), className: 'btn--ghost', onClick: () => finish(false) },
        {
          label: confirmLabel,
          className: danger ? 'btn--danger' : 'btn',
          onClick: () => finish(true),
        },
      ],
      onMount: (root) => {
        root.addEventListener('click', (e) => {
          if (e.target === root) finish(false);
        });
      },
    });
    const observer = new MutationObserver(() => {
      if (!document.body.contains(document.querySelector('.modal-back'))) {
        observer.disconnect();
        finish(false);
        close();
      }
    });
    observer.observe(document.body, { childList: true });
  });
}

// ---------- Скелетоны ----------
export function skeletonList(rows = 4) {
  return `<div aria-hidden="true">${Array.from({ length: rows })
    .map(() => '<div class="sk sk--row"></div>')
    .join('')}</div>`;
}

export function skeletonChat(rows = 6) {
  return `<div aria-hidden="true">${Array.from({ length: rows })
    .map((_, i) => `<div class="sk sk--chat${i % 2 ? ' right' : ''}"></div>`)
    .join('')}</div>`;
}

export function skeletonCard() {
  return `<div aria-hidden="true"><div class="sk sk--title"></div><div class="sk sk--line"></div><div class="sk sk--line"></div><div class="sk sk--line" style="width:70%"></div></div>`;
}

export function skeletonBlock(height = 160) {
  return `<div class="sk sk--block" style="height:${height}px" aria-hidden="true"></div>`;
}

export function setBusy(button, busy, busyLabel = t('common.wait')) {
  if (!button) return;
  if (busy) {
    button.dataset.label = button.textContent;
    button.textContent = busyLabel;
    button.disabled = true;
  } else {
    if (button.dataset.label) button.textContent = button.dataset.label;
    button.disabled = false;
  }
}
