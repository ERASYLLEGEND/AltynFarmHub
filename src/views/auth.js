import { supabase, describeError } from '../supabase.js';
import { ROLES, ROLE_KEYS } from '../roles.js';
import { esc, setBusy, toast } from '../ui.js';
import { icon } from '../icons.js';

function roleOptions(selected = 'farmer') {
  return ROLE_KEYS.map((key) => {
    const r = ROLES[key];
    return `
      <label class="role-opt${key === selected ? ' is-active' : ''}" data-role-opt="${key}">
        <input type="radio" name="role" value="${key}"${key === selected ? ' checked' : ''} />
        <span>
          <span class="role-opt__name">${esc(r.name)}</span>
          <span class="role-opt__desc">${esc(r.start)}</span>
        </span>
      </label>`;
  }).join('');
}

export const loginView = {
  title: 'Вход',
  render() {
    return `
      <div class="auth">
        <div class="auth__head">
          <div class="auth__title">AltynFarmHub</div>
          <div class="auth__sub">Кабинет фермерской команды</div>
        </div>
        <div class="card">
          <h2>Вход</h2>
          <form id="login-form" novalidate>
            <div class="field">
              <label for="login-email">Email</label>
              <input class="input" id="login-email" name="email" type="email" autocomplete="email" required />
            </div>
            <div class="field">
              <label for="login-password">Пароль</label>
              <input class="input" id="login-password" name="password" type="password" autocomplete="current-password" required />
            </div>
            <p class="error-text" id="login-error" hidden></p>
            <button class="btn btn--block" type="submit">${icon('logout', 16)} Войти</button>
          </form>
          <div class="auth__switch">Нет аккаунта? <a href="#/register">Зарегистрироваться</a></div>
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
        errorEl.textContent = 'Заполните email и пароль.';
        errorEl.hidden = false;
        return;
      }
      const btn = form.querySelector('button[type="submit"]');
      setBusy(btn, true, 'Входим...');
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
  title: 'Регистрация',
  render() {
    return `
      <div class="auth">
        <div class="auth__head">
          <div class="auth__title">AltynFarmHub</div>
          <div class="auth__sub">Создайте аккаунт фермерской команды</div>
        </div>
        <div class="card">
          <h2>Регистрация</h2>
          <form id="register-form" novalidate>
            <div class="field">
              <label for="reg-name">Имя и фамилия</label>
              <input class="input" id="reg-name" name="name" type="text" autocomplete="name" required />
            </div>
            <div class="field">
              <label for="reg-email">Email</label>
              <input class="input" id="reg-email" name="email" type="email" autocomplete="email" required />
            </div>
            <div class="field">
              <label for="reg-password">Пароль</label>
              <input class="input" id="reg-password" name="password" type="password" autocomplete="new-password" minlength="6" required />
              <div class="hint">Минимум 6 символов.</div>
            </div>
            <div class="field">
              <label>Роль в команде</label>
              <div class="role-list">${roleOptions()}</div>
            </div>
            <div class="field">
              <label class="check">
                <input type="checkbox" id="reg-terms" name="terms" required />
                <span>
                  Я принимаю <a href="#/terms" target="_blank" rel="noopener">Условия использования</a>
                  и <a href="#/privacy" target="_blank" rel="noopener">Политику конфиденциальности</a>,
                  включая обработку персональных данных.
                </span>
              </label>
            </div>
            <p class="error-text" id="reg-error" hidden></p>
            <p class="ok-text" id="reg-ok" hidden></p>
            <button class="btn btn--block" type="submit">${icon('check', 16)} Зарегистрироваться</button>
          </form>
          <div class="auth__switch">Уже есть аккаунт? <a href="#/login">Войти</a></div>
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
        errorEl.textContent = 'Заполните имя, email и пароль.';
        errorEl.hidden = false;
        return;
      }
      if (password.length < 6) {
        errorEl.textContent = 'Пароль должен быть не короче 6 символов.';
        errorEl.hidden = false;
        return;
      }
      if (!terms) {
        errorEl.textContent = 'Без согласия с Условиями использования и Политикой конфиденциальности регистрация невозможна.';
        errorEl.hidden = false;
        return;
      }

      const btn = form.querySelector('button[type="submit"]');
      setBusy(btn, true, 'Создаём аккаунт...');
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
          toast('Аккаунт создан. Добро пожаловать.', 'ok');
          window.__altynRefreshAuth && window.__altynRefreshAuth();
        } else {
          okEl.textContent = 'Аккаунт создан. Подтвердите email по ссылке из письма, затем войдите.';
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
