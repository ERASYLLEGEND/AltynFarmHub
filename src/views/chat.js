import { listMessages, listRooms, sendMessage, subscribeToRoom } from '../data.js';
import { describeError } from '../supabase.js';
import { roleLabel } from '../roles.js';
import { esc, fmtTime, fmtDate, skeletonChat, toast } from '../ui.js';
import { icon } from '../icons.js';
import { navigate } from '../router.js';
import { t } from '../i18n.js';

function roomLabel(room, meId) {
  if (room.type === 'team') return room.name || t('chat.team_room');
  if (room.type === 'group') return t('chat.group_prefix', { name: room.name || t('chat.no_name') });
  const other = (room.members || []).find((m) => m.user_id !== meId);
  const name = other && other.profile ? other.profile.name : t('chat.dm');
  const role = other && other.profile ? roleLabel(other.profile) : '';
  return role ? `${name}, ${role}` : name;
}

function roomKindLabel(room) {
  if (room.type === 'team') return t('chat.kind.team');
  if (room.type === 'group') return t('chat.kind.group');
  return t('chat.kind.dm');
}

function sortRooms(rooms) {
  const order = { team: 0, group: 1, dm: 2 };
  return [...rooms].sort((a, b) => {
    const d = order[a.type] - order[b.type];
    if (d !== 0) return d;
    return (a.name || '').localeCompare(b.name || '');
  });
}

function messageHtml(msg, meId) {
  const mine = msg.author_id === meId;
  const author = msg.author ? `${msg.author.name}, ${roleLabel(msg.author)}` : t('chat.member');
  return `
    <div class="msg${mine ? ' msg--mine' : ''}" data-id="${esc(msg.id)}">
      <div class="msg__head">${esc(author)} - ${esc(fmtTime(msg.created_at))}</div>
      <div class="msg__bubble">${esc(msg.text)}</div>
    </div>`;
}

function messagesHtml(messages, meId) {
  if (!messages.length) return `<div class="empty">${esc(t('chat.empty_messages'))}</div>`;
  let lastDate = '';
  return messages
    .map((m) => {
      const d = fmtDate(m.created_at);
      const sep = d !== lastDate ? `<div class="muted" style="text-align:center;margin:6px 0 12px">${esc(d)}</div>` : '';
      lastDate = d;
      return sep + messageHtml(m, meId);
    })
    .join('');
}

export const chatView = {
  title: 'chat.page_title',
  render() {
    return `
      <div class="page-head">
        <div>
          <h1>${esc(t('chat.head_title'))}</h1>
          <p class="page-head__sub">${esc(t('chat.head_sub'))}</p>
        </div>
      </div>
      <div class="chat">
        <div class="card">
          <div class="card__head"><h2 class="card__title">${esc(t('chat.rooms'))}</h2></div>
          <div id="rooms-list">${skeletonChat(4)}</div>
        </div>
        <div class="card chat__panel">
          <div class="card__head"><h2 class="card__title" id="chat-room-title">${esc(t('chat.select_room'))}</h2></div>
          <div class="chat__messages notranslate" id="chat-messages" translate="no"><div class="empty">${esc(t('chat.select_room_hint'))}</div></div>
          <form class="chat__form" id="chat-form" hidden>
            <input class="input" id="chat-input" type="text" placeholder="${esc(t('chat.input_placeholder'))}" autocomplete="off" />
            <button class="btn" type="submit" title="${esc(t('chat.send'))}">${icon('send', 16)}</button>
          </form>
        </div>
      </div>`;
  },

  async mount(root, ctx) {
    const roomsEl = root.querySelector('#rooms-list');
    const messagesEl = root.querySelector('#chat-messages');
    const titleEl = root.querySelector('#chat-room-title');
    const formEl = root.querySelector('#chat-form');
    const inputEl = root.querySelector('#chat-input');
    const meId = ctx.profile.id;

    let rooms = [];
    let activeRoomId = ctx.query.get('room') || null;
    let unsubscribe = null;

    async function openRoom(roomId) {
      activeRoomId = roomId;
      roomsEl.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('is-active', b.dataset.room === roomId);
      });
      const room = rooms.find((r) => r.id === roomId);
      titleEl.textContent = room ? `${roomLabel(room, meId)} (${roomKindLabel(room)})` : t('chat.page_title');
      messagesEl.innerHTML = skeletonChat(6);
      formEl.hidden = false;

      if (unsubscribe) {
        await unsubscribe();
        unsubscribe = null;
      }

      async function load() {
        try {
          const messages = await listMessages(roomId);
          const atBottom = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 80;
          messagesEl.innerHTML = messagesHtml(messages, meId);
          if (atBottom) messagesEl.scrollTop = messagesEl.scrollHeight;
        } catch (err) {
          messagesEl.innerHTML = `<div class="empty">${esc(describeError(err))}</div>`;
        }
      }

      await load();
      unsubscribe = subscribeToRoom(roomId, async (payload) => {
        if (payload && payload.author_id === meId) return;
        await load();
      });
      ctx.cleanups.push(() => {
        if (unsubscribe) unsubscribe();
      });
    }

    async function loadRooms() {
      try {
        rooms = sortRooms(await listRooms());
        if (!rooms.length) {
          roomsEl.innerHTML = `<div class="empty">${esc(t('chat.no_rooms'))}</div>`;
          return;
        }
        roomsEl.innerHTML = `<ul class="rooms">${rooms
          .map(
            (r) => `
            <li>
              <button class="js-room${r.id === activeRoomId ? ' is-active' : ''}" data-room="${esc(r.id)}">
                <span>${esc(roomLabel(r, meId))}</span>
                <span class="pill pill--muted">${esc(roomKindLabel(r))}</span>
              </button>
            </li>`
          )
          .join('')}</ul>`;

        roomsEl.querySelectorAll('.js-room').forEach((btn) => {
          btn.addEventListener('click', () => {
            navigate(`/chat?room=${btn.dataset.room}`);
            openRoom(btn.dataset.room);
          });
        });

        const target = rooms.find((r) => r.id === activeRoomId) || rooms[0];
        if (target) await openRoom(target.id);
      } catch (err) {
        roomsEl.innerHTML = `<div class="empty">${esc(describeError(err))}</div>`;
      }
    }

    formEl.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = inputEl.value.trim();
      if (!text || !activeRoomId) return;
      inputEl.value = '';
      try {
        await sendMessage(activeRoomId, text);
        const messages = await listMessages(activeRoomId);
        messagesEl.innerHTML = messagesHtml(messages, meId);
        messagesEl.scrollTop = messagesEl.scrollHeight;
      } catch (err) {
        toast(describeError(err), 'error');
        inputEl.value = text;
      }
    });

    await loadRooms();
  },
};
