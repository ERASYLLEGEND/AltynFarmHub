import { updateProfile } from '../data.js';
import { supabase, describeError } from '../supabase.js';
import { roleLabel } from '../roles.js';
import { esc, fmtDate, setBusy, toast, confirmDialog } from '../ui.js';
import { icon } from '../icons.js';
import { navigate } from '../router.js';
import { t } from '../i18n.js';

export const profileView = {
  title: 'profile.page_title',
  render(ctx) {
    const p = ctx.profile;
    return `
      <div class="page-head">
        <div>
          <h1>${esc(t('profile.page_title'))}</h1>
          <p class="page-head__sub">${esc(t('profile.sub'))}</p>
        </div>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">${esc(t('profile.credentials'))}</h2></div>
        <form id="profile-form" novalidate>
          <div class="grid grid--2">
            <div class="field">
              <label for="profile-name">${esc(t('profile.name'))}</label>
              <input class="input" id="profile-name" name="name" type="text" value="${esc(p.name)}" required />
            </div>
            <div class="field">
              <label for="profile-email">Email</label>
              <input class="input" id="profile-email" type="email" value="${esc(ctx.email)}" disabled />
              <div class="hint">${esc(t('profile.email_hint'))}</div>
            </div>
          </div>
          <div class="field">
            <label for="profile-role">${esc(t('profile.role'))}</label>
            <input class="input" id="profile-role" type="text" value="${esc(roleLabel(p))}" disabled />
            <div class="hint">${esc(t('profile.role_hint'))}</div>
          </div>
          <p class="error-text" id="profile-error" hidden></p>
          <button class="btn" type="submit">${icon('check', 16)} ${esc(t('profile.save'))}</button>
        </form>
        <hr class="divider" />
        <div class="row__meta">
          <span>${esc(t('profile.created', { date: fmtDate(p.created_at) }))}</span>
          <span>${p.terms_accepted_at ? esc(t('profile.terms_accepted', { date: fmtDate(p.terms_accepted_at) })) : esc(t('profile.not_fixed'))}</span>
          <span>${esc(t('profile.current_role', { role: roleLabel(p) }))}</span>
        </div>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">${esc(t('profile.session'))}</h2></div>
        <p class="muted">${esc(t('profile.session_text'))}</p>
        <button class="btn btn--ghost" id="logout-btn">${icon('logout', 16)} ${esc(t('profile.logout'))}</button>
      </div>

      <div class="card">
        <div class="card__head"><h2 class="card__title">${esc(t('profile.delete_section'))}</h2></div>
        <p class="muted">
          ${esc(t('profile.delete_text'))}
        </p>
        <button class="btn btn--danger" id="delete-btn">${icon('trash', 16)} ${esc(t('profile.delete_btn'))}</button>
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
        errorEl.textContent = t('profile.error_name');
        errorEl.hidden = false;
        return;
      }
      const btn = form.querySelector('button[type="submit"]');
      setBusy(btn, true, t('profile.saving'));
      try {
        await updateProfile(ctx.profile.id, { name });
        toast(t('profile.saved'), 'ok');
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
        title: t('profile.confirm_delete_title'),
        text: t('profile.confirm_delete_text'),
        confirmLabel: t('profile.delete_btn'),
        danger: true,
      });
      if (!ok) return;

      const btn = root.querySelector('#delete-btn');
      setBusy(btn, true, t('profile.deleting'));
      try {
        await ctx.deleteAccount();
        toast(t('profile.deleted'), 'ok');
        await supabase.auth.signOut();
        navigate('/login');
      } catch (err) {
        toast(describeError(err), 'error');
        setBusy(btn, false);
      }
    });
  },
};
