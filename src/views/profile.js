import { updateProfile } from '../data.js';
import { supabase, describeError } from '../supabase.js';
import { roleLabel } from '../roles.js';
import { esc, fmtDate, setBusy, toast, confirmDialog } from '../ui.js';
import { icon } from '../icons.js';
import { navigate } from '../router.js';

export const profileView = {
  title: 'Профиль',
  render(ctx) {
    const p = ctx.profile;
    return `
      <div class="page-head">
        <div>
          <h1>Профиль</h1>
          <p class="page-head__sub">Имя можно изменить в любой момент. Роль назначается при регистрации и определяет стартовый экран и настройку ИИ-помощника.</p>
        </div>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">Учётные данные</h2></div>
        <form id="profile-form" novalidate>
          <div class="grid grid--2">
            <div class="field">
              <label for="profile-name">Имя и фамилия</label>
              <input class="input" id="profile-name" name="name" type="text" value="${esc(p.name)}" required />
            </div>
            <div class="field">
              <label for="profile-email">Email</label>
              <input class="input" id="profile-email" type="email" value="${esc(ctx.email)}" disabled />
              <div class="hint">Email изменяется только через службу поддержки.</div>
            </div>
          </div>
          <div class="field">
            <label for="profile-role">Роль в команде</label>
            <input class="input" id="profile-role" type="text" value="${esc(roleLabel(p))}" disabled />
            <div class="hint">Роль назначается при регистрации и не меняется самостоятельно.</div>
          </div>
          <p class="error-text" id="profile-error" hidden></p>
          <button class="btn" type="submit">${icon('check', 16)} Сохранить изменения</button>
        </form>
        <hr class="divider" />
        <div class="row__meta">
          <span>Аккаунт создан: ${esc(fmtDate(p.created_at))}</span>
          <span>Согласие с условиями: ${p.terms_accepted_at ? esc(fmtDate(p.terms_accepted_at)) : 'не зафиксировано'}</span>
          <span>Текущая роль: ${esc(roleLabel(p))}</span>
        </div>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">Сессия</h2></div>
        <p class="muted">Выход завершает сессию на этом устройстве. Данные остаются в аккаунте.</p>
        <button class="btn btn--ghost" id="logout-btn">${icon('logout', 16)} Выйти из аккаунта</button>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">Удаление аккаунта</h2></div>
        <p class="muted">
          Удаление необратимо: профиль, задачи, записи журнала, сообщения и уведомления будут удалены.
        </p>
        <button class="btn btn--danger" id="delete-btn">${icon('trash', 16)} Удалить аккаунт</button>
      </div>`;
  },

  mount(root, ctx) {
    const form = root.querySelector('#profile-form');
    const errorEl = root.querySelector('#profile-error');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorEl.hidden = true;
      const name = root.querySelector('#profile-name').value.trim();
      if (!name) {
        errorEl.textContent = 'Имя не может быть пустым.';
        errorEl.hidden = false;
        return;
      }
      const btn = form.querySelector('button[type="submit"]');
      setBusy(btn, true, 'Сохраняем...');
      try {
        await updateProfile(ctx.profile.id, { name });
        toast('Профиль обновлён.', 'ok');
        await ctx.refresh();
      } catch (err) {
        errorEl.textContent = describeError(err);
        errorEl.hidden = false;
      } finally {
        setBusy(btn, false);
      }
    });

    root.querySelector('#logout-btn').addEventListener('click', async () => {
      await supabase.auth.signOut();
      navigate('/login');
    });

    root.querySelector('#delete-btn').addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Удалить аккаунт навсегда?',
        text: 'Все ваши данные будут удалены без возможности восстановления. Продолжить?',
        confirmLabel: 'Удалить аккаунт',
        danger: true,
      });
      if (!ok) return;

      const btn = root.querySelector('#delete-btn');
      setBusy(btn, true, 'Удаляем...');
      try {
        await ctx.deleteAccount();
        toast('Аккаунт удалён.', 'ok');
        await supabase.auth.signOut();
        navigate('/login');
      } catch (err) {
        toast(describeError(err), 'error');
        setBusy(btn, false);
      }
    });
  },
};
