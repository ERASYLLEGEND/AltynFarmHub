import { supabase, describeError } from '../supabase.js';
import { ROLE_KEYS, roleName, roleStart } from '../roles.js';
import { esc, setBusy, toast } from '../ui.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';

function roleOptions(selected = 'farmer') {
  return ROLE_KEYS.map((key) => {
    return `
      <label class="role-opt${key === selected ? ' is-active' : ''}" data-role-opt="${key}">
        <input type="radio" name="role" value="${key}"${key === selected ? ' checked' : ''} />
        <span>
          <span class="role-opt__name">${esc(roleName(key))}</span>
          <span class="role-opt__desc">${esc(roleStart(key))}</span>
        </span>
      </label>`;
  }).join('');
}

export const loginView = {
  title: 'auth.login.title',
  render() {
    return `
      <div class="auth">
        <div class="auth__head">
          <div class="auth__title">AltynFarmHub</div>
          <div class="auth__sub">${esc(t('auth.login.subtitle'))}</div>
        </div>
        <div class="card">
          <h2>${esc(t('auth.login.title'))}</h2>
          <form id="login-form" novalidate>
            <div class="field">
              <label for="login-email">${esc(t('auth.email'))}</label>
              <input class="input" id="login-email" name="email" type="email" autocomplete="email" required />
            </div>
            <div class="field">
              <label for="login-password">${esc(t('auth.password'))}</label>
              <input class="input" id="login-password" name="password" type="password" autocomplete="current-password" required />
            </div>
            <p class="error-text" id="login-error" hidden></p>
            <button class="btn btn--block" type="submit">${icon('logout', 16)} ${esc(t('auth.login.submit'))}</button>
          </form>
          <div class="auth__switch">${esc(t('auth.login.no_account'))} <a href="#/register">${esc(t('auth.register.link'))}</a></div>
        </div>
      </div>`;
  },
  mount(root) {
    const form = root.querySelector('#login-form');
    const errorEl = root.querySelector('#login-error');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorEl.hidden = true;
      const email = root.querySelector('#login-email').value.trim();
      const password = root.querySelector('#login-password').value;
      if (!email || !password) {
        errorEl.textContent = t('auth.login.error_empty');
        errorEl.hidden = false;
        return;
      }
      const btn = form.querySelector('button[type="submit"]');
      setBusy(btn, true, t('auth.login.busy'));
      try {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        window.__altynRefreshAuth && window.__altynRefreshAuth();
      } catch (err) {
        errorEl.textContent = describeError(err);
        errorEl.hidden = false;
      } finally {
        setBusy(btn, false);
      }
    });
  },
};

export const registerView = {
  title: 'auth.register.title',
  render() {
    return `
      <div class="auth">
        <div class="auth__head">
          <div class="auth__title">AltynFarmHub</div>
          <div class="auth__sub">${esc(t('auth.register.subtitle'))}</div>
        </div>
        <div class="card">
          <h2>${esc(t('auth.register.title'))}</h2>
          <form id="register-form" novalidate>
            <div class="field">
              <label for="reg-name">${esc(t('auth.name'))}</label>
              <input class="input" id="reg-name" name="name" type="text" autocomplete="name" required />
            </div>
            <div class="field">
              <label for="reg-email">${esc(t('auth.email'))}</label>
              <input class="input" id="reg-email" name="email" type="email" autocomplete="email" required />
            </div>
            <div class="field">
              <label for="reg-password">${esc(t('auth.password'))}</label>
              <input class="input" id="reg-password" name="password" type="password" autocomplete="new-password" minlength="6" required />
              <div class="hint">${esc(t('auth.password_hint'))}</div>
            </div>
            <div class="field">
              <label>${esc(t('auth.role'))}</label>
              <div class="role-list">${roleOptions()}</div>
            </div>
            <div class="field">
              <label class="check">
                <input type="checkbox" id="reg-terms" name="terms" required />
                <span>
                  ${esc(t('auth.terms_prefix'))} <a href="#/terms" target="_blank" rel="noopener">${esc(t('auth.terms_link'))}</a>
                  ${esc(t('auth.terms_and'))} <a href="#/privacy" target="_blank" rel="noopener">${esc(t('auth.privacy_link'))}</a>${esc(t('auth.terms_suffix'))}
                </span>
              </label>
            </div>
            <p class="error-text" id="reg-error" hidden></p>
            <p class="ok-text" id="reg-ok" hidden></p>
            <button class="btn btn--block" type="submit">${icon('check', 16)} ${esc(t('auth.register.submit'))}</button>
          </form>
          <div class="auth__switch">${esc(t('auth.have_account'))} <a href="#/login">${esc(t('auth.login.link'))}</a></div>
        </div>
      </div>`;
  },
  mount(root) {
    const form = root.querySelector('#register-form');
    const errorEl = root.querySelector('#reg-error');
    const okEl = root.querySelector('#reg-ok');

    root.querySelectorAll('[data-role-opt]').forEach((label) => {
      label.addEventListener('click', () => {
        root.querySelectorAll('[data-role-opt]').forEach((l) => l.classList.remove('is-active'));
        label.classList.add('is-active');
      });
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorEl.hidden = true;
      okEl.hidden = true;

      const name = root.querySelector('#reg-name').value.trim();
      const email = root.querySelector('#reg-email').value.trim();
      const password = root.querySelector('#reg-password').value;
      const role = (form.querySelector('input[name="role"]:checked') || {}).value || 'farmer';
      const terms = form.querySelector('#reg-terms').checked;

      if (!name || !email || !password) {
        errorEl.textContent = t('auth.error_fields');
        errorEl.hidden = false;
        return;
      }
      if (password.length < 6) {
        errorEl.textContent = t('auth.error_password');
        errorEl.hidden = false;
        return;
      }
      if (!terms) {
        errorEl.textContent = t('auth.error_terms');
        errorEl.hidden = false;
        return;
      }

      const btn = form.querySelector('button[type="submit"]');
      setBusy(btn, true, t('auth.register.busy'));
      try {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { name, role, terms_accepted: true },
            emailRedirectTo: `${location.origin}${location.pathname}`,
          },
        });
        if (error) throw error;

        if (data && data.session) {
          toast(t('auth.ok_created'), 'ok');
          window.__altynRefreshAuth && window.__altynRefreshAuth();
        } else {
          okEl.textContent = t('auth.ok_confirm_email');
          okEl.hidden = false;
          form.reset();
          root.querySelectorAll('[data-role-opt]').forEach((l) => l.classList.remove('is-active'));
        }
      } catch (err) {
        errorEl.textContent = describeError(err);
        errorEl.hidden = false;
      } finally {
        setBusy(btn, false);
      }
    });
  },
};
