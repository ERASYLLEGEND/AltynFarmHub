import { createTask, deleteTask, listGroups, listTasks, listWorkers, setTaskDone } from '../data.js';
import { describeError } from '../supabase.js';
import { roleLabel } from '../roles.js';
import { esc, fmtDate, skeletonList, setBusy, toast, confirmDialog, todayISO } from '../ui.js';
import { icon } from '../icons.js';

export function canToggleTask(task, ctx) {
  const me = ctx.profile.id;
  if (task.assignee_id === me || task.created_by === me) return true;
  if (task.group_id && ctx.myGroupIds.has(task.group_id)) return true;
  return false;
}

export function taskListHtml(tasks, ctx, { emptyText = 'Задач нет.', showTarget = true } = {}) {
  if (!tasks.length) return `<div class="empty">${esc(emptyText)}</div>`;

  return `<ul class="list">${tasks
    .map((t) => {
      const target = t.group
        ? `Группа: ${esc(t.group.name)}`
        : t.assignee
        ? `${esc(t.assignee.name)}, ${esc(roleLabel(t.assignee))}`
        : 'Исполнитель не указан';
      const overdue = !t.done && t.due_date && t.due_date < todayISO();
      const canToggle = canToggleTask(t, ctx);
      const urgent = !!t.is_urgent && !t.done;
      return `
        <li${urgent ? ' class="is-urgent"' : ''}>
          <div class="row">
            <button class="task-check${t.done ? ' is-done' : ''} js-task-toggle" data-id="${esc(t.id)}"
              data-done="${t.done}" ${canToggle ? '' : 'disabled'}
              title="${canToggle ? 'Отметить выполнение' : 'Отметить может исполнитель или автор задачи'}">
              ${icon('check', 13)}
            </button>
            <div class="row__main">
              <div class="row__title${t.done ? ' is-done' : ''}${urgent ? ' is-urgent' : ''}">
                ${urgent ? `<span class="pill pill--danger">${icon('warning', 12)} Срочно</span> ` : ''}${esc(t.title)}
              </div>
              ${t.description ? `<div class="muted">${esc(t.description)}</div>` : ''}
              <div class="row__meta">
                ${showTarget ? `<span>${target}</span>` : ''}
                <span>${t.due_date ? `Срок: ${esc(fmtDate(t.due_date))}` : 'Без срока'}</span>
                ${overdue ? `<span class="warn-note">${icon('warning', 13)} Просрочено</span>` : ''}
              </div>
            </div>
            ${canToggle && t.created_by === ctx.profile.id
              ? `<button class="btn btn--ghost btn--icon js-task-del" data-id="${esc(t.id)}" title="Удалить задачу">${icon('trash', 15)}</button>`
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
        title: 'Удалить задачу?',
        text: 'Задача будет удалена без возможности восстановления.',
        confirmLabel: 'Удалить',
        danger: true,
      });
      if (!ok) return;
      try {
        await deleteTask(btn.dataset.id);
        toast('Задача удалена.', 'ok');
        if (onChanged) await onChanged();
      } catch (err) {
        toast(describeError(err), 'error');
      }
    });
  });
}

// ---------- Страница задач ----------
export const tasksView = {
  title: 'Задачи',
  render(ctx) {
    return `
      <div class="page-head">
        <div>
          <h1>Задачи</h1>
          <p class="page-head__sub">Список на день, исполнитель или группа, срок и отметка о выполнении.</p>
        </div>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">Новая задача</h2></div>
        <form id="task-form" novalidate>
          <div class="field">
            <label for="task-title">Название</label>
            <input class="input" id="task-title" name="title" type="text" required />
          </div>
          <div class="field">
            <label for="task-desc">Описание</label>
            <textarea class="textarea" id="task-desc" name="description" placeholder="Что нужно сделать"></textarea>
          </div>
          <div class="grid grid--3">
            <div class="field">
              <label for="task-target-type">Кому</label>
              <select class="select" id="task-target-type" name="targetType">
                <option value="assignee">Сотруднику</option>
                <option value="group">Группе</option>
              </select>
            </div>
            <div class="field" id="task-assignee-wrap">
              <label for="task-assignee">Сотрудник</label>
              <select class="select" id="task-assignee" name="assignee"></select>
            </div>
            <div class="field" id="task-group-wrap" hidden>
              <label for="task-group">Группа</label>
              <select class="select" id="task-group" name="group"></select>
            </div>
            <div class="field">
              <label for="task-due">Срок</label>
              <input class="input" id="task-due" name="due_date" type="date" value="${todayISO()}" />
            </div>
          </div>
          ${
            ctx.isAdmin
              ? `<label class="check" style="gap:8px;margin-bottom:12px">
                  <input type="checkbox" id="task-urgent" />
                  <span>Приоритетная (красная): уведомление всем сотрудникам</span>
                </label>`
              : ''
          }
          <p class="error-text" id="task-error" hidden></p>
          <button class="btn" type="submit">${icon('plus', 16)} Поставить задачу</button>
        </form>
      </div>

      <div class="card">
        <div class="card__head">
          <h2 class="card__title">Список задач</h2>
          <div class="inline">
            <input class="input" type="date" id="tasks-date" style="width:auto" aria-label="Дата" />
            <label class="check" style="gap:6px">
              <input type="checkbox" id="tasks-open" />
              <span>Только незакрытые</span>
            </label>
            <button class="btn btn--ghost btn--sm" id="tasks-reset">Все даты</button>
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
        listEl.innerHTML = taskListHtml(tasks, ctx, { emptyText: 'На эту дату задач нет.' });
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
        : '<option value="">Нет сотрудников</option>';
      groupSelect.innerHTML = groups.length
        ? groups.map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')
        : '<option value="">Нет групп</option>';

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
          errorEl.textContent = 'Введите название задачи.';
          errorEl.hidden = false;
          return;
        }
        const useGroup = targetType.value === 'group';
        const targetId = useGroup ? groupSelect.value : assigneeSelect.value;
        if (!targetId) {
          errorEl.textContent = useGroup ? 'Сначала создайте группу.' : 'Выберите сотрудника.';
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
        setBusy(btn, true, 'Сохраняем...');
        try {
          await createTask(payload);
          toast('Задача поставлена.', 'ok');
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
