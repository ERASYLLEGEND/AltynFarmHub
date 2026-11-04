import { createTask, deleteTask, listGroups, listTasks, listWorkers, setTaskDone } from '../data.js';
import { describeError } from '../supabase.js';
import { roleLabel } from '../roles.js';
import { esc, fmtDate, skeletonList, setBusy, toast, confirmDialog, todayISO } from '../ui.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';

export function canToggleTask(task, ctx) {
  const me = ctx.profile.id;
  if (task.assignee_id === me || task.created_by === me) return true;
  if (task.group_id && ctx.myGroupIds.has(task.group_id)) return true;
  return false;
}

export function taskListHtml(tasks, ctx, { emptyText = t('tasks.empty'), showTarget = true } = {}) {
  if (!tasks.length) return `<div class="empty">${esc(emptyText)}</div>`;

  return `<ul class="list">${tasks
    .map((task) => {
      const target = task.group
        ? esc(t('tasks.group_prefix', { name: task.group.name }))
        : task.assignee
        ? `${esc(task.assignee.name)}, ${esc(roleLabel(task.assignee))}`
        : esc(t('tasks.no_assignee'));
      const overdue = !task.done && task.due_date && task.due_date < todayISO();
      const canToggle = canToggleTask(task, ctx);
      const urgent = !!task.is_urgent && !task.done;
      return `
        <li${urgent ? ' class="is-urgent"' : ''}>
          <div class="row">
            <button class="task-check${task.done ? ' is-done' : ''} js-task-toggle" data-id="${esc(task.id)}"
              data-done="${task.done}" ${canToggle ? '' : 'disabled'}
              title="${esc(canToggle ? t('tasks.toggle_done') : t('tasks.toggle_forbidden'))}">
              ${icon('check', 13)}
            </button>
            <div class="row__main">
              <div class="row__title${task.done ? ' is-done' : ''}${urgent ? ' is-urgent' : ''}">
                ${urgent ? `<span class="pill pill--danger">${icon('warning', 12)} ${esc(t('tasks.urgent'))}</span> ` : ''}${esc(task.title)}
              </div>
              ${task.description ? `<div class="muted">${esc(task.description)}</div>` : ''}
              <div class="row__meta">
                ${showTarget ? `<span>${target}</span>` : ''}
                <span>${task.due_date ? esc(t('tasks.due', { date: fmtDate(task.due_date) })) : esc(t('tasks.no_due'))}</span>
                ${overdue ? `<span class="warn-note">${icon('warning', 13)} ${esc(t('tasks.overdue'))}</span>` : ''}
              </div>
            </div>
            ${canToggle && task.created_by === ctx.profile.id
              ? `<button class="btn btn--ghost btn--icon js-task-del" data-id="${esc(task.id)}" title="${esc(t('common.delete'))}">${icon('trash', 15)}</button>`
              : ''}
          </div>
        </li>`;
    })
    .join('')}</ul>`;
}

export function mountTaskList(root, ctx, onChanged) {
  root.querySelectorAll('.js-task-toggle').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const next = btn.dataset.done !== 'true';
      btn.disabled = true;
      try {
        await setTaskDone(btn.dataset.id, next);
        if (onChanged) await onChanged();
      } catch (err) {
        toast(describeError(err), 'error');
        btn.disabled = false;
      }
    });
  });

  root.querySelectorAll('.js-task-del').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: t('tasks.delete_title'),
        text: t('tasks.delete_text'),
        confirmLabel: t('common.delete'),
        danger: true,
      });
      if (!ok) return;
      try {
        await deleteTask(btn.dataset.id);
        toast(t('tasks.deleted'), 'ok');
        if (onChanged) await onChanged();
      } catch (err) {
        toast(describeError(err), 'error');
      }
    });
  });
}

// ---------- Страница задач ----------
export const tasksView = {
  title: 'nav.tasks',
  render(ctx) {
    return `
      <div class="page-head">
        <div>
          <h1>${esc(t('nav.tasks'))}</h1>
          <p class="page-head__sub">${esc(t('tasks.page_sub'))}</p>
        </div>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">${esc(t('tasks.new'))}</h2></div>
        <form id="task-form" novalidate>
          <div class="field">
            <label for="task-title">${esc(t('tasks.field_title'))}</label>
            <input class="input" id="task-title" name="title" type="text" required />
          </div>
          <div class="field">
            <label for="task-desc">${esc(t('tasks.field_desc'))}</label>
            <textarea class="textarea" id="task-desc" name="description" placeholder="${esc(t('tasks.desc_placeholder'))}"></textarea>
          </div>
          <div class="grid grid--3">
            <div class="field">
              <label for="task-target-type">${esc(t('tasks.field_target'))}</label>
              <select class="select" id="task-target-type" name="targetType">
                <option value="assignee">${esc(t('tasks.opt_assignee'))}</option>
                <option value="group">${esc(t('tasks.opt_group'))}</option>
              </select>
            </div>
            <div class="field" id="task-assignee-wrap">
              <label for="task-assignee">${esc(t('tasks.field_assignee'))}</label>
              <select class="select" id="task-assignee" name="assignee"></select>
            </div>
            <div class="field" id="task-group-wrap" hidden>
              <label for="task-group">${esc(t('tasks.field_group'))}</label>
              <select class="select" id="task-group" name="group"></select>
            </div>
            <div class="field">
              <label for="task-due">${esc(t('tasks.field_due'))}</label>
              <input class="input" id="task-due" name="due_date" type="date" value="${todayISO()}" />
            </div>
          </div>
          ${
            ctx.isAdmin
              ? `<label class="check" style="gap:8px;margin-bottom:12px">
                  <input type="checkbox" id="task-urgent" />
                  <span>${esc(t('tasks.urgent_check'))}</span>
                </label>`
              : ''
          }
          <p class="error-text" id="task-error" hidden></p>
          <button class="btn" type="submit">${icon('plus', 16)} ${esc(t('tasks.create'))}</button>
        </form>
      </div>

      <div class="card">
        <div class="card__head">
          <h2 class="card__title">${esc(t('tasks.list_title'))}</h2>
          <div class="inline">
            <input class="input" type="date" id="tasks-date" style="width:auto" aria-label="${esc(t('tasks.date_aria'))}" />
            <label class="check" style="gap:6px">
              <input type="checkbox" id="tasks-open" />
              <span>${esc(t('tasks.only_open'))}</span>
            </label>
            <button class="btn btn--ghost btn--sm" id="tasks-reset">${esc(t('tasks.all_dates'))}</button>
          </div>
        </div>
        <div id="tasks-list">${skeletonList(4)}</div>
      </div>`;
  },
  async mount(root, ctx) {
    const listEl = root.querySelector('#tasks-list');
    const dateEl = root.querySelector('#tasks-date');
    const openEl = root.querySelector('#tasks-open');

    dateEl.value = todayISO();

    async function load() {
      try {
        const date = dateEl.value || null;
        const tasks = await listTasks({ date, onlyOpen: openEl.checked });
        listEl.innerHTML = taskListHtml(tasks, ctx, { emptyText: t('tasks.empty_date') });
        mountTaskList(listEl, ctx, load);
      } catch (err) {
        listEl.innerHTML = `<div class="empty">${esc(describeError(err))}</div>`;
      }
    }

    {
      const form = root.querySelector('#task-form');
      const targetType = root.querySelector('#task-target-type');
      const assigneeWrap = root.querySelector('#task-assignee-wrap');
      const groupWrap = root.querySelector('#task-group-wrap');
      const assigneeSelect = root.querySelector('#task-assignee');
      const groupSelect = root.querySelector('#task-group');
      const errorEl = root.querySelector('#task-error');
      const urgentEl = root.querySelector('#task-urgent');

      let workers = [];
      let groups = [];
      try {
        [workers, groups] = await Promise.all([listWorkers(), listGroups()]);
      } catch (err) {
        toast(describeError(err), 'error');
      }

      assigneeSelect.innerHTML = workers.length
        ? workers.map((w) => `<option value="${esc(w.id)}">${esc(w.name)} - ${esc(roleLabel(w))}</option>`).join('')
        : `<option value="">${esc(t('tasks.no_workers'))}</option>`;
      groupSelect.innerHTML = groups.length
        ? groups.map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')
        : `<option value="">${esc(t('tasks.no_groups'))}</option>`;

      targetType.addEventListener('change', () => {
        const isGroup = targetType.value === 'group';
        groupWrap.hidden = !isGroup;
        assigneeWrap.hidden = isGroup;
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errorEl.hidden = true;
        const title = root.querySelector('#task-title').value.trim();
        if (!title) {
          errorEl.textContent = t('tasks.error_title');
          errorEl.hidden = false;
          return;
        }
        const useGroup = targetType.value === 'group';
        const targetId = useGroup ? groupSelect.value : assigneeSelect.value;
        if (!targetId) {
          errorEl.textContent = useGroup ? t('tasks.error_group') : t('tasks.error_assignee');
          errorEl.hidden = false;
          return;
        }

        const payload = {
          title,
          description: root.querySelector('#task-desc').value.trim() || null,
          due_date: root.querySelector('#task-due').value || null,
        };
        if (urgentEl && urgentEl.checked) payload.is_urgent = true;
        if (useGroup) payload.group_id = targetId;
        else payload.assignee_id = targetId;

        const btn = form.querySelector('button[type="submit"]');
        setBusy(btn, true, t('tasks.saving'));
        try {
          await createTask(payload);
          toast(t('tasks.created'), 'ok');
          root.querySelector('#task-title').value = '';
          root.querySelector('#task-desc').value = '';
          if (urgentEl) urgentEl.checked = false;
          await load();
        } catch (err) {
          errorEl.textContent = describeError(err);
          errorEl.hidden = false;
        } finally {
          setBusy(btn, false);
        }
      });
    }

    dateEl.addEventListener('change', load);
    openEl.addEventListener('change', load);
    root.querySelector('#tasks-reset').addEventListener('click', () => {
      dateEl.value = '';
      load();
    });

    await load();
  },
};
