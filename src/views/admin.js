import {
  adminDeleteUser,
  deleteGroup,
  listGroupMembers,
  listGroups,
  listJournal,
  listTasks,
  listWorkers,
} from '../data.js';
import { describeError } from '../supabase.js';
import { roleLabel } from '../roles.js';
import { confirmDialog, esc, fmtDate, skeletonList, toast } from '../ui.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';

export const adminView = {
  title: 'admin.page_title',
  render(ctx) {
    if (!ctx.isAdmin) {
      return `
        <div class="page-head"><h1>${esc(t('admin.page_title'))}</h1></div>
        <div class="card"><div class="empty">${esc(t('admin.denied'))}</div></div>`;
    }

    return `
      <div class="page-head">
        <div>
          <h1>${esc(t('admin.page_title'))}</h1>
          <p class="page-head__sub">${esc(t('admin.sub'))}</p>
        </div>
      </div>

      <div id="admin-stats">${skeletonList(1)}</div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">${esc(t('admin.users'))}</h2></div>
        <div id="admin-users">${skeletonList(4)}</div>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">${esc(t('admin.teams'))}</h2></div>
        <div id="admin-groups">${skeletonList(3)}</div>
      </div>`;
  },

  async mount(root, ctx) {
    if (!ctx.isAdmin) return;

    const statsEl = root.querySelector('#admin-stats');
    const usersEl = root.querySelector('#admin-users');
    const groupsEl = root.querySelector('#admin-groups');

    let workers = [];
    let groups = [];

    const workerName = (id) => {
      const w = workers.find((x) => x.id === id);
      return w ? w.name : t('admin.unknown');
    };

    function renderStats(tasks, entries) {
      statsEl.innerHTML = `
        <div class="stats">
          <div class="stat-tile"><span class="stat__value">${workers.length}</span><span class="stat__label">${esc(t('admin.stat.users'))}</span></div>
          <div class="stat-tile"><span class="stat__value">${groups.length}</span><span class="stat__label">${esc(t('admin.stat.teams'))}</span></div>
          <div class="stat-tile"><span class="stat__value">${tasks.length}</span><span class="stat__label">${esc(t('admin.stat.tasks'))}</span></div>
          <div class="stat-tile"><span class="stat__value">${entries.length}</span><span class="stat__label">${esc(t('admin.stat.entries'))}</span></div>
        </div>`;
    }

    function renderUsers() {
      if (!workers.length) {
        usersEl.innerHTML = `<div class="empty">${esc(t('admin.no_users'))}</div>`;
        return;
      }
      usersEl.innerHTML = `<ul class="list">${workers
        .map(
          (w) => `
          <li>
            <div class="row">
              <div class="row__main">
                <div class="row__title">
                  ${esc(w.name)}${w.id === ctx.profile.id ? ' ' + esc(t('common.you')) : ''}
                  ${w.is_admin ? `<span class="pill pill--gold">${icon('shield', 12)} ${esc(t('shell.admin_badge'))}</span>` : ''}
                </div>
                <div class="row__meta">
                  ${w.is_admin ? '' : `<span>${esc(roleLabel(w))}</span>`}
                  <span>${esc(t('admin.since', { date: fmtDate(w.created_at) }))}</span>
                </div>
              </div>
              ${
                w.id === ctx.profile.id
                  ? `<span class="muted">${esc(t('admin.current_account'))}</span>`
                  : `<button class="btn btn--ghost btn--sm js-user-del" data-id="${esc(w.id)}" data-name="${esc(w.name)}">${icon('trash', 15)} ${esc(t('common.delete'))}</button>`
              }
            </div>
          </li>`
        )
        .join('')}</ul>`;

      usersEl.querySelectorAll('.js-user-del').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: t('admin.delete_user_title'),
            text: t('admin.delete_user_text', { name: btn.dataset.name }),
            confirmLabel: t('common.delete'),
            danger: true,
          });
          if (!ok) return;
          try {
            await adminDeleteUser(btn.dataset.id);
            toast(t('admin.account_deleted'), 'ok');
            await loadAll();
          } catch (err) {
            toast(describeError(err), 'error');
          }
        });
      });
    }

    async function renderGroups() {
      if (!groups.length) {
        groupsEl.innerHTML = `<div class="empty">${esc(t('admin.no_teams'))}</div>`;
        return;
      }
      const cards = [];
      for (const g of groups) {
        let members = [];
        try {
          members = await listGroupMembers(g.id);
        } catch (err) {
          members = [];
        }
        cards.push(`
          <div class="card">
            <div class="card__head">
              <h3 class="card__title">${esc(g.name)}</h3>
              <button class="btn btn--ghost btn--sm js-group-del" data-id="${esc(g.id)}" data-name="${esc(g.name)}">${icon('trash', 15)} ${esc(t('common.delete'))}</button>
            </div>
            <div class="row__meta">
              <span>${esc(t('admin.owner', { name: workerName(g.owner_id) }))}</span>
              <span>${esc(t('admin.members_count', { count: members.length }))}</span>
              <span>${esc(t('admin.created', { date: fmtDate(g.created_at) }))}</span>
            </div>
          </div>`);
      }
      groupsEl.innerHTML = cards.join('');

      groupsEl.querySelectorAll('.js-group-del').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: t('admin.delete_team_title'),
            text: t('admin.delete_team_text', { name: btn.dataset.name }),
            confirmLabel: t('common.delete'),
            danger: true,
          });
          if (!ok) return;
          try {
            await deleteGroup(btn.dataset.id);
            toast(t('admin.team_deleted'), 'ok');
            await loadAll();
          } catch (err) {
            toast(describeError(err), 'error');
          }
        });
      });
    }

    async function loadAll() {
      try {
        const [w, g, tasks, entries] = await Promise.all([
          listWorkers(),
          listGroups(),
          listTasks({ limit: 1000 }),
          listJournal({ limit: 1000 }),
        ]);
        workers = w;
        groups = g;
        renderStats(tasks, entries);
        renderUsers();
        await renderGroups();
      } catch (err) {
        usersEl.innerHTML = `<div class="empty">${esc(describeError(err))}</div>`;
        toast(describeError(err), 'error');
      }
    }

    await loadAll();
  },
};
