import {
  createAiChat,
  deleteAiChat,
  listAiChats,
  listAiMessages,
  renameAiChat,
  saveAiMessage,
} from '../data.js';
import { describeError } from '../supabase.js';
import { esc, confirmDialog, showModal, skeletonList, setBusy, toast } from '../ui.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';

// Заголовок чата из первого вопроса.
function titleFrom(text) {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > 48 ? `${t.slice(0, 48)}…` : t;
}

function messageHtml(m) {
  const kind = m.role === 'user' ? 'user' : 'bot';
  return `<div class="ai-msg ai-msg--${kind}">${esc(m.text)}</div>`;
}

function errorText(err) {
  const status = err && err.status;
  if (status === 429) return t('ai.error_429');
  if (status === 503) return t('ai.error_503');
  if (status === 401) return t('ai.error_401');
  return (err && err.message) || t('ai.error_generic');
}

function chatsHtml(chats, activeId) {
  if (!chats.length) return `<li><div class="empty">${esc(t('ai.no_chats'))}</div></li>`;
  return chats
    .map(
      (c) => `
      <li>
        <button type="button" class="${c.id === activeId ? 'is-active' : ''}" data-id="${esc(c.id)}">
          <span class="ai-chat__title">${esc(c.title)}</span>
        </button>
      </li>`
    )
    .join('');
}

export const aiView = {
  title: 'ai.page_title',
  render(ctx) {
    return `
      <div class="page-head">
        <div>
          <h1>${esc(t('ai.head'))}</h1>
          <p class="page-head__sub">${esc(t('ai.sub'))}</p>
        </div>
        <span class="pill pill--muted">${icon('leaf', 14)} ${esc(t('ai.role', { role: ctx.roleName }))}</span>
      </div>

      <div class="chat">
        <div class="card">
          <div class="card__head">
            <h2 class="card__title">${esc(t('ai.my_chats'))}</h2>
            <button class="btn btn--ghost btn--sm" id="ai-new" type="button">${icon('plus', 14)} ${esc(t('ai.new'))}</button>
          </div>
          <ul class="rooms ai-chats" id="ai-chats">${skeletonList(4)}</ul>
        </div>

        <div class="card chat__panel">
          <div class="card__head">
            <h2 class="card__title" id="ai-title">${esc(t('ai.new_chat'))}</h2>
            <div class="ai__tools">
              <button class="btn btn--ghost btn--icon" id="ai-rename" type="button" title="${esc(t('ai.rename_aria'))}" hidden>${icon('pencil', 16)}</button>
              <button class="btn btn--ghost btn--icon" id="ai-delete" type="button" title="${esc(t('ai.delete_aria'))}" hidden>${icon('trash', 16)}</button>
            </div>
          </div>
          <div class="ai-log" id="ai-log"></div>
          <form class="ai-form" id="ai-form">
            <input class="input" id="ai-input" type="text" placeholder="${esc(t('ai.input_placeholder'))}" autocomplete="off" />
            <button class="btn" type="submit">${icon('send', 16)} ${esc(t('ai.ask'))}</button>
          </form>
        </div>
      </div>`;
  },

  async mount(root, ctx) {
    const listEl = root.querySelector('#ai-chats');
    const logEl = root.querySelector('#ai-log');
    const titleEl = root.querySelector('#ai-title');
    const formEl = root.querySelector('#ai-form');
    const inputEl = root.querySelector('#ai-input');
    const newBtn = root.querySelector('#ai-new');
    const renameBtn = root.querySelector('#ai-rename');
    const deleteBtn = root.querySelector('#ai-delete');
    const submitBtn = formEl.querySelector('button[type="submit"]');

    let chats = [];
    let activeId = null;
    let history = []; // [{ role: 'user'|'model', text }] для контекста ИИ
    let busy = false;

    function syncHead() {
      const chat = chats.find((c) => c.id === activeId);
      titleEl.textContent = chat ? chat.title : t('ai.new_chat');
      renameBtn.hidden = !activeId;
      deleteBtn.hidden = !activeId;
    }

    function renderList() {
      listEl.innerHTML = chatsHtml(chats, activeId);
      listEl.querySelectorAll('button[data-id]').forEach((btn) => {
        btn.addEventListener('click', () => openChat(btn.dataset.id));
      });
      syncHead();
    }

    function renderLog(messages) {
      if (!messages.length) {
        logEl.innerHTML = `<div class="ai-msg ai-msg--bot">${esc(t('ai.greeting'))}</div>`;
        return;
      }
      logEl.innerHTML = messages.map(messageHtml).join('');
      logEl.scrollTop = logEl.scrollHeight;
    }

    async function refreshChats() {
      chats = await listAiChats();
      renderList();
    }

    async function openChat(id) {
      activeId = id;
      history = [];
      renderList();
      logEl.innerHTML = skeletonList(4);
      try {
        const rows = await listAiMessages(id);
        history = rows.map((m) => ({ role: m.role, text: m.text }));
      } catch (err) {
        toast(describeError(err), 'error');
      }
      renderLog(history);
      inputEl.focus();
    }

    function startNewChat() {
      activeId = null;
      history = [];
      renderList();
      renderLog([]);
      inputEl.focus();
    }

    newBtn.addEventListener('click', startNewChat);

    renameBtn.addEventListener('click', () => {
      if (!activeId) return;
      const chat = chats.find((c) => c.id === activeId);
      showModal({
        title: t('ai.rename_title'),
        body: `<input class="input" id="ai-rename-input" type="text" maxlength="80" value="${esc(chat ? chat.title : '')}" />`,
        actions: [
          { label: t('common.cancel'), className: 'btn--ghost' },
          {
            label: t('common.save'),
            className: 'btn',
            onClick: async ({ modal }) => {
              const value = modal.querySelector('#ai-rename-input').value.trim();
              if (!value) return false;
              try {
                await renameAiChat(activeId, value);
                await refreshChats();
              } catch (err) {
                toast(describeError(err), 'error');
                return false;
              }
            },
          },
        ],
        onMount: (back) => {
          const field = back.querySelector('#ai-rename-input');
          if (field) {
            field.focus();
            field.select();
          }
        },
      });
    });

    deleteBtn.addEventListener('click', async () => {
      if (!activeId) return;
      const chat = chats.find((c) => c.id === activeId);
      const ok = await confirmDialog({
        title: t('ai.delete_title'),
        text: t('ai.delete_text', { title: chat ? chat.title : '' }),
        confirmLabel: t('common.delete'),
        danger: true,
      });
      if (!ok) return;
      try {
        await deleteAiChat(activeId);
        activeId = null;
        history = [];
        await refreshChats();
        renderLog([]);
        toast(t('ai.deleted'), 'info');
      } catch (err) {
        toast(describeError(err), 'error');
      }
    });

    formEl.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      const text = inputEl.value.trim();
      if (!text) return;

      inputEl.value = '';
      busy = true;
      setBusy(submitBtn, true, t('ai.thinking'));

      try {
        // Первый вопрос в новом чате создаёт сам чат.
        if (!activeId) {
          const chat = await createAiChat(titleFrom(text));
          activeId = chat.id;
          chats = [chat, ...chats];
          renderList();
        }

        history.push({ role: 'user', text });
        await saveAiMessage(activeId, 'user', text);
        renderLog([...history, { role: 'model', text: t('ai.thinking') }]);

        const data = await ctx.askAi(history.map((m) => ({ role: m.role, text: m.text })));
        const reply = data.reply;

        history.push({ role: 'model', text: reply });
        await saveAiMessage(activeId, 'model', reply);
        renderLog(history);
        await refreshChats();
      } catch (err) {
        renderLog(history);
        const node = document.createElement('div');
        node.className = 'ai-msg ai-msg--error';
        node.textContent = errorText(err);
        logEl.appendChild(node);
        logEl.scrollTop = logEl.scrollHeight;
      } finally {
        busy = false;
        setBusy(submitBtn, false);
        inputEl.focus();
      }
    });

    inputEl.focus();

    try {
      await refreshChats();
      if (chats.length) {
        await openChat(chats[0].id);
      } else {
        renderLog([]);
      }
    } catch (err) {
      listEl.innerHTML = `<li><div class="empty">${esc(t('ai.load_error'))}</div></li>`;
      renderLog([]);
    }
  },
};
