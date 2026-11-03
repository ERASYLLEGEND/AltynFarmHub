import {
  addGroupMember,
  createGroup,
  deleteGroup,
  listGroupMembers,
  listGroups,
  listWorkers,
  removeGroupMember,
  getOrCreateDm,
} from '../data.js';
import { describeError } from '../supabase.js';
import { roleLabel } from '../roles.js';
import { esc, skeletonList, setBusy, toast, confirmDialog, fmtDate } from '../ui.js';
import { icon } from '../icons.js';
import { navigate } from '../router.js';

export const groupsView = {
  title: 'Группы и работники',
  render(ctx) {
    if (ctx.profile.role !== 'farmer' && !ctx.isAdmin) {
      return `
        <div class="page-head"><h1>Группы и работники</h1></div>
        <div class="card"><div class="empty">Раздел доступен владельцу команды - пользователю с ролью «Фермер».</div></div>`;
    }

    return `
      <div class="page-head">
        <div>
          <h1>Группы и работники</h1>
          <p class="page-head__sub">База работников с профессиями, создание групп и добавление людей в группу.</p>
        </div>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">Новая группа</h2></div>
        <form id="group-form" class="inline" novalidate>
          <input class="input" id="group-name" type="text" placeholder="Название группы, например Бригада 2" style="flex:1;min-width:220px" />
          <button class="btn" type="submit">${icon('plus', 16)} Создать группу</button>
        </form>
        <p class="error-text" id="group-error" hidden></p>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">Группы</h2></div>
        <div id="groups-list">${skeletonList(3)}</div>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">База работников</h2></div>
        <div id="workers-list">${skeletonList(4)}</div>
      </div>`;
  },

  async mount(root, ctx) {
    if (ctx.profile.role !== 'farmer' && !ctx.isAdmin) return;

    const groupsEl = root.querySelector('#groups-list');
    const workersEl = root.querySelector('#workers-list');
    const errorEl = root.querySelector('#group-error');

    let workers = [];

    async function loadWorkers() {
      workers = await listWorkers();
      workersEl.innerHTML = workers.length
        ? `<ul class="list">${workers
            .map(
              (w) => `
              <li>
                <div class="row">
                  <div class="row__main">
                    <div class="row__title">${esc(w.name)}${w.id === ctx.profile.id ? ' (вы)' : ''}</div>
                    <div class="row__meta">
                      <span>${esc(roleLabel(w))}</span>
                      <span>В сервисе с ${esc(fmtDate(w.created_at))}</span>
                    </div>
                  </div>
                  ${
                    w.id === ctx.profile.id
                      ? ''
                      : `<button class="btn btn--ghost btn--sm js-dm" data-id="${esc(w.id)}">${icon('chat', 15)} Написать</button>`
                  }
                </div>
              </li>`
            )
            .join('')}</ul>`
        : '<div class="empty">Работников пока нет. Пригласите коллег зарегистрироваться в сервисе.</div>';

      workersEl.querySelectorAll('.js-dm').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            const roomId = await getOrCreateDm(btn.dataset.id);
            navigate(`/chat?room=${roomId}`);
          } catch (err) {
            toast(describeError(err), 'error');
          }
        });
      });
    }

    async function renderGroupCard(group) {
      const members = await listGroupMembers(group.id);
      const memberIds = new Set(members.map((m) => m.user_id));
      const available = workers.filter((w) => !memberIds.has(w.id));

      return `
        <div class="card" data-group="${esc(group.id)}">
          <div class="card__head">
            <h3 class="card__title">${esc(group.name)}</h3>
            <button class="btn btn--ghost btn--icon js-group-del" data-id="${esc(group.id)}" title="Удалить группу">${icon('trash', 15)}</button>
          </div>
          ${
            members.length
              ? `<ul class="list">${members
                  .map(
                    (m) => `
                    <li>
                      <div class="row">
                        <div class="row__main">
                          <div class="row__title">${esc(m.profile ? m.profile.name : 'Участник')}${
                      m.user_id === ctx.profile.id ? ' (владелец)' : ''
                    }</div>
                          <div class="row__meta"><span>${esc(m.profile ? roleLabel(m.profile) : '')}</span></div>
                        </div>
                        ${
                          m.user_id === ctx.profile.id
                            ? ''
                            : `<button class="btn btn--ghost btn--sm js-member-del" data-group="${esc(group.id)}" data-user="${esc(m.user_id)}">Убрать</button>`
                        }
                      </div>
                    </li>`
                  )
                  .join('')}</ul>`
              : '<div class="empty">В группе пока никого нет.</div>'
          }
          <div class="inline" style="margin-top:12px">
            <select class="select js-member-select" data-group="${esc(group.id)}" style="flex:1;min-width:200px">
              ${
                available.length
                  ? available.map((w) => `<option value="${esc(w.id)}">${esc(w.name)} - ${esc(roleLabel(w))}</option>`).join('')
                  : '<option value="">Все работники уже в группе</option>'
              }
            </select>
            <button class="btn btn--ghost js-member-add" data-group="${esc(group.id)}" ${available.length ? '' : 'disabled'}>
              ${icon('add_user', 15)} Добавить
            </button>
          </div>
        </div>`;
    }

    async function loadGroups() {
      try {
        const groups = await listGroups();
        if (!groups.length) {
          groupsEl.innerHTML = '<div class="empty">Групп пока нет. Создайте первую группу.</div>';
          return;
        }
        const cards = [];
        for (const g of groups) cards.push(await renderGroupCard(g));
        groupsEl.innerHTML = cards.join('');
        wireGroupEvents();
      } catch (err) {
        groupsEl.innerHTML = `<div class="empty">${esc(describeError(err))}</div>`;
      }
    }

    function wireGroupEvents() {
      groupsEl.querySelectorAll('.js-member-add').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const groupId = btn.dataset.group;
          const select = groupsEl.querySelector(`.js-member-select[data-group="${groupId}"]`);
          if (!select || !select.value) return;
          setBusy(btn, true, 'Добавляем...');
          try {
            await addGroupMember(groupId, select.value);
            toast('Работник добавлен в группу.', 'ok');
            await loadGroups();
          } catch (err) {
            toast(describeError(err), 'error');
            setBusy(btn, false);
          }
        });
      });

      groupsEl.querySelectorAll('.js-member-del').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: 'Убрать из группы?',
            text: 'Работник будет удалён из состава группы. Задачи группы останутся.',
            confirmLabel: 'Убрать',
            danger: true,
          });
          if (!ok) return;
          try {
            await removeGroupMember(btn.dataset.group, btn.dataset.user);
            toast('Работник убран из группы.', 'ok');
            await loadGroups();
          } catch (err) {
            toast(describeError(err), 'error');
          }
        });
      });

      groupsEl.querySelectorAll('.js-group-del').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: 'Удалить группу?',
            text: 'Группа, её чат и состав будут удалены. Задачи потеряют привязку к группе.',
            confirmLabel: 'Удалить',
            danger: true,
          });
          if (!ok) return;
          try {
            await deleteGroup(btn.dataset.id);
            toast('Группа удалена.', 'ok');
            await loadGroups();
          } catch (err) {
            toast(describeError(err), 'error');
          }
        });
      });
    }

    root.querySelector('#group-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      errorEl.hidden = true;
      const nameInput = root.querySelector('#group-name');
      const name = nameInput.value.trim();
      if (!name) {
        errorEl.textContent = 'Введите название группы.';
        errorEl.hidden = false;
        return;
      }
      const btn = e.target.querySelector('button[type="submit"]');
      setBusy(btn, true, 'Создаём...');
      try {
        await createGroup(name);
        nameInput.value = '';
        toast('Группа создана.', 'ok');
        await loadGroups();
      } catch (err) {
        errorEl.textContent = describeError(err);
        errorEl.hidden = false;
      } finally {
        setBusy(btn, false);
      }
    });

    try {
      await loadWorkers();
      await loadGroups();
    } catch (err) {
      toast(describeError(err), 'error');
    }
  },
};
