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
import { t } from '../i18n.js';

export const groupsView = {
  title: 'groups.page_title',
  render(ctx) {
    if (ctx.profile.role !== 'farmer' && !ctx.isAdmin) {
      return `
        <div class="page-head"><h1>${esc(t('groups.page_title'))}</h1></div>
        <div class="card"><div class="empty">${esc(t('groups.denied'))}</div></div>`;
    }

    return `
      <div class="page-head">
        <div>
          <h1>${esc(t('groups.page_title'))}</h1>
          <p class="page-head__sub">${esc(t('groups.sub'))}</p>
        </div>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">${esc(t('groups.new'))}</h2></div>
        <form id="group-form" class="inline" novalidate>
          <input class="input" id="group-name" type="text" placeholder="${esc(t('groups.name_placeholder'))}" style="flex:1;min-width:220px" />
          <button class="btn" type="submit">${icon('plus', 16)} ${esc(t('groups.create'))}</button>
        </form>
        <p class="error-text" id="group-error" hidden></p>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">${esc(t('groups.list'))}</h2></div>
        <div id="groups-list">${skeletonList(3)}</div>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">${esc(t('groups.workers'))}</h2></div>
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
                    <div class="row__title">${esc(w.name)}${w.id === ctx.profile.id ? ` ${esc(t('common.you'))}` : ''}</div>
                    <div class="row__meta">
                      <span>${esc(roleLabel(w))}</span>
                      <span>${esc(t('groups.since', { date: fmtDate(w.created_at) }))}</span>
                    </div>
                  </div>
                  ${
                    w.id === ctx.profile.id
                      ? ''
                      : `<button class="btn btn--ghost btn--sm js-dm" data-id="${esc(w.id)}">${icon('chat', 15)} ${esc(t('groups.write'))}</button>`
                  }
                </div>
              </li>`
            )
            .join('')}</ul>`
        : `<div class="empty">${esc(t('groups.no_workers'))}</div>`;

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
            <button class="btn btn--ghost btn--icon js-group-del" data-id="${esc(group.id)}" title="${esc(t('groups.delete_aria'))}">${icon('trash', 15)}</button>
          </div>
          ${
            members.length
              ? `<ul class="list">${members
                  .map(
                    (m) => `
                    <li>
                      <div class="row">
                        <div class="row__main">
                          <div class="row__title">${esc(m.profile ? m.profile.name : t('groups.member'))}${
                      m.user_id === ctx.profile.id ? ` ${esc(t('common.owner'))}` : ''
                    }</div>
                          <div class="row__meta"><span>${esc(m.profile ? roleLabel(m.profile) : '')}</span></div>
                        </div>
                        ${
                          m.user_id === ctx.profile.id
                            ? ''
                            : `<button class="btn btn--ghost btn--sm js-member-del" data-group="${esc(group.id)}" data-user="${esc(m.user_id)}">${esc(t('groups.remove'))}</button>`
                        }
                      </div>
                    </li>`
                  )
                  .join('')}</ul>`
              : `<div class="empty">${esc(t('groups.empty_group'))}</div>`
          }
          <div class="inline" style="margin-top:12px">
            <select class="select js-member-select" data-group="${esc(group.id)}" style="flex:1;min-width:200px">
              ${
                available.length
                  ? available.map((w) => `<option value="${esc(w.id)}">${esc(w.name)} - ${esc(roleLabel(w))}</option>`).join('')
                  : `<option value="">${esc(t('groups.all_in_group'))}</option>`
              }
            </select>
            <button class="btn btn--ghost js-member-add" data-group="${esc(group.id)}" ${available.length ? '' : 'disabled'}>
              ${icon('add_user', 15)} ${esc(t('groups.add'))}
            </button>
          </div>
        </div>`;
    }

    async function loadGroups() {
      try {
        const groups = await listGroups();
        if (!groups.length) {
          groupsEl.innerHTML = `<div class="empty">${esc(t('groups.empty_list'))}</div>`;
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
          setBusy(btn, true, t('groups.adding'));
          try {
            await addGroupMember(groupId, select.value);
            toast(t('groups.worker_added'), 'ok');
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
            title: t('groups.remove_title'),
            text: t('groups.remove_text'),
            confirmLabel: t('groups.remove'),
            danger: true,
          });
          if (!ok) return;
          try {
            await removeGroupMember(btn.dataset.group, btn.dataset.user);
            toast(t('groups.worker_removed'), 'ok');
            await loadGroups();
          } catch (err) {
            toast(describeError(err), 'error');
          }
        });
      });

      groupsEl.querySelectorAll('.js-group-del').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: t('groups.delete_title'),
            text: t('groups.delete_text'),
            confirmLabel: t('common.delete'),
            danger: true,
          });
          if (!ok) return;
          try {
            await deleteGroup(btn.dataset.id);
            toast(t('groups.deleted'), 'ok');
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
        errorEl.textContent = t('groups.error_name');
        errorEl.hidden = false;
        return;
      }
      const btn = e.target.querySelector('button[type="submit"]');
      setBusy(btn, true, t('groups.creating'));
      try {
        await createGroup(name);
        nameInput.value = '';
        toast(t('groups.created'), 'ok');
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
