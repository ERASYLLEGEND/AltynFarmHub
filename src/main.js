import { supabase, isConfigured, describeError } from './supabase.js';
import { currentRoute, navigate, onRouteChange } from './router.js';
import {
  askAi,
  deleteAccount,
  getProfile,
  listGroups,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToNotifications,
} from './data.js';
import { esc, fmtDateTime, relativeLabel, toast, skeletonList } from './ui.js';
import { icon } from './icons.js';
import { markTypeLabel } from './fields.js';
import { roleLabel } from './roles.js';
import { initI18n, onLangChange, t, getLang, setLang, LANGS } from './i18n.js';

import { loginView, registerView } from './views/auth.js';
import { termsView, privacyView } from './views/legal.js';
import { dashboardView } from './views/dashboard.js';
import { tasksView } from './views/tasks.js';
import { journalView } from './views/journal.js';
import { groupsView } from './views/groups.js';
import { chatView } from './views/chat.js';
import { mapView } from './views/map.js';
import { irrigationView } from './views/irrigation.js';
import { documentsView } from './views/documents.js';
import { reportsView } from './views/reports.js';
import { aiView } from './views/ai.js';
import { adminView } from './views/admin.js';
import { profileView } from './views/profile.js';

const app = document.getElementById('app');

const ROUTES = {
  '/login': { view: loginView, public: true },
  '/register': { view: registerView, public: true },
  '/terms': { view: termsView, public: true },
  '/privacy': { view: privacyView, public: true },
  '/': { view: dashboardView },
  '/tasks': { view: tasksView },
  '/journal': { view: journalView },
  '/groups': { view: groupsView },
  '/chat': { view: chatView },
  '/map': { view: mapView },
  '/irrigation': { view: irrigationView },
  '/documents': { view: documentsView },
  '/reports': { view: reportsView },
  '/ai': { view: aiView },
  '/admin': { view: adminView },
  '/profile': { view: profileView },
};

const NAV = [
  { path: '/', label: 'nav.home', icon: 'home' },
  { path: '/tasks', label: 'nav.tasks', icon: 'clipboard' },
  { path: '/journal', label: 'nav.journal', icon: 'notebook' },
  { path: '/chat', label: 'nav.chat', icon: 'chat' },
  { path: '/groups', label: 'nav.groups', icon: 'users', roles: ['farmer'] },
  { path: '/map', label: 'nav.map', icon: 'map' },
  { path: '/irrigation', label: 'nav.irrigation', icon: 'droplet' },
  { path: '/documents', label: 'nav.documents', icon: 'file' },
  { path: '/reports', label: 'nav.reports', icon: 'chart' },
  { path: '/ai', label: 'nav.ai', icon: 'leaf' },
  { path: '/admin', label: 'nav.admin', icon: 'shield', adminOnly: true },
];

const state = {
  session: null,
  email: '',
  profile: null,
  myGroupIds: new Set(),
  notifications: [],
  unread: 0,
};

let cleanups = [];
let notifUnsubscribe = null;
let rendering = false;
let rerenderQueued = false;

// Свёрнут ли левый сайдбар (запоминаем выбор пользователя).
let sidebarCollapsed = localStorage.getItem('altyn_sidebar_collapsed') === '1';

// ---------- Переключатель языка ----------
function langSwitchHtml() {
  const current = getLang();
  const buttons = LANGS.map(
    (lang) =>
      `<button type="button" class="lang-switch__btn${
        lang === current ? ' is-active' : ''
      }" data-lang="${lang}" aria-pressed="${lang === current}">${esc(t(`lang.${lang}`))}</button>`
  ).join('');
  return `<div class="lang-switch" role="group" aria-label="${esc(t('lang.switch_label'))}">${buttons}</div>`;
}

// ---------- Служебные экраны ----------
function renderConfigScreen() {
  app.innerHTML = `
    <div class="app">
      <header class="topbar">
        <div class="topbar__inner">
          <a class="logo" href="#/">AltynFarmHub</a>
          <div class="spacer"></div>
          ${langSwitchHtml()}
        </div>
      </header>
      <main class="main">
        <div class="config-warning card">
          <h1>${esc(t('config.title'))}</h1>
          <p class="muted">${esc(t('config.text'))}</p>
        </div>
      </main>
      ${footerHtml()}
    </div>`;
}

function renderNotFound() {
  app.innerHTML = `
    <div class="app">
      <header class="topbar"><div class="topbar__inner"><a class="logo" href="#/">AltynFarmHub</a><div class="spacer"></div>${langSwitchHtml()}</div></header>
      <main class="main">
        <div class="card">
          <h1>${esc(t('notfound.title'))}</h1>
          <p class="muted">${esc(t('notfound.text'))}</p>
          <a class="btn" href="#/">${esc(t('common.back_home'))}</a>
        </div>
      </main>
      ${footerHtml()}
    </div>`;
}

function footerHtml() {
  return `
    <footer class="footer">
      <div class="footer__inner">
        <div>${esc(t('footer.tagline'))}</div>
        <div class="footer__links">
          <a href="#/terms">${esc(t('footer.terms'))}</a>
          <a href="#/privacy">${esc(t('footer.privacy'))}</a>
        </div>
      </div>
    </footer>`;
}

// ---------- Оболочка ----------
function navHtml(path) {
  const items = NAV.filter((item) => {
    if (item.adminOnly && !state.profile.is_admin) return false;
    if (item.roles && !item.roles.includes(state.profile.role)) return false;
    return true;
  });
  return items
    .map((item) => {
      const active = item.path === '/' ? path === '/' : path.startsWith(item.path);
      const label = t(item.label);
      return `<a href="#${item.path}" class="${active ? 'is-active' : ''}" title="${esc(label)}">${icon(
        item.icon,
        18
      )}<span class="side-nav__label">${esc(label)}</span></a>`;
    })
    .join('');
}

function shellHtml(route, content, title) {
  return `
    <div class="app${sidebarCollapsed ? ' sidebar-collapsed' : ''}" id="app-shell">
      <aside class="sidebar" id="sidebar">
        <div class="sidebar__head">
          <a class="side-logo" href="#/">
            <img src="/logo.png" class="side-logo__img" width="32" height="32" alt="" />
            <span class="side-logo__text">AltynFarmHub</span>
          </a>
          <button class="side-toggle" id="sidebar-toggle" type="button" title="${esc(
            sidebarCollapsed ? t('shell.expand_menu') : t('shell.collapse_menu')
          )}" aria-label="${esc(t('shell.collapse_menu'))}">${icon('panel', 18)}</button>
        </div>
        <nav class="side-nav">${navHtml(route.path)}</nav>
        <div class="sidebar__foot">
          <a class="side-profile" href="#/profile" title="${esc(t('nav.profile'))}">${icon(
            'user',
            18
          )}<span class="side-nav__label">${esc(t('nav.profile'))}</span></a>
        </div>
      </aside>
      <div class="scrim" id="sidebar-scrim"></div>
      <div class="content">
        <header class="topbar">
          <div class="topbar__inner">
            <button class="topbar__burger" id="sidebar-open" type="button" aria-label="${esc(
              t('shell.open_menu')
            )}">${icon('menu', 20)}</button>
            <a class="topbar__logo" href="#/">
              <img src="/logo.png" width="24" height="24" alt="" style="vertical-align: middle; margin-right: 8px; border-radius: 6px;" />
              AltynFarmHub
            </a>
            <div class="topbar__title">${esc(title || '')}</div>
            <div class="spacer"></div>
            <div class="topbar__right">
              ${langSwitchHtml()}
              ${
                state.profile.is_admin
                  ? `<span class="pill pill--gold topbar__admin" title="${esc(
                      t('shell.service_account')
                    )}">${icon('shield', 14)} ${esc(t('shell.admin_badge'))}</span>`
                  : ''
              }
              <div class="bell-wrap">
                <button class="btn btn--ghost btn--icon" id="bell-btn" title="${esc(
                  t('shell.notifications')
                )}" aria-label="${esc(t('shell.notifications'))}">
                  ${icon('bell', 17)}
                  <span class="bell__badge" id="bell-badge" ${state.unread ? '' : 'hidden'}>${state.unread}</span>
                </button>
                <div class="dropdown" id="notif-dropdown" hidden></div>
              </div>
            </div>
          </div>
        </header>
        <main class="main" id="main-content">${content}</main>
        ${footerHtml()}
      </div>
    </div>`;
}

// Переключение и открытие левого меню.
function wireSidebar() {
  const shell = document.getElementById('app-shell');
  if (!shell) return;
  const toggle = document.getElementById('sidebar-toggle');
  const openBtn = document.getElementById('sidebar-open');
  const scrim = document.getElementById('sidebar-scrim');
  const closeMobile = () => shell.classList.remove('sidebar-open');

  if (toggle) {
    toggle.addEventListener('click', () => {
      // На узких экранах сайдбар выезжает поверх контента, сворачивать нечего.
      if (window.matchMedia('(max-width: 900px)').matches) {
        closeMobile();
        return;
      }
      sidebarCollapsed = !sidebarCollapsed;
      localStorage.setItem('altyn_sidebar_collapsed', sidebarCollapsed ? '1' : '0');
      shell.classList.toggle('sidebar-collapsed', sidebarCollapsed);
      toggle.setAttribute('title', sidebarCollapsed ? t('shell.expand_menu') : t('shell.collapse_menu'));
    });
  }
  if (openBtn) openBtn.addEventListener('click', () => shell.classList.add('sidebar-open'));
  if (scrim) scrim.addEventListener('click', closeMobile);
  shell.querySelectorAll('.side-nav a, .side-profile').forEach((a) => a.addEventListener('click', closeMobile));
}

function ctxFor(query) {
  return {
    profile: state.profile,
    email: state.email,
    query,
    myGroupIds: state.myGroupIds,
    roleName: roleLabel(state.profile),
    isAdmin: !!state.profile.is_admin,
    cleanups,
    refresh: reloadProfileAndRender,
    deleteAccount,
    askAi,
  };
}

// ---------- Уведомления ----------
// Текст уведомления собирается по ключу перевода, поэтому язык переключается
// без перезаписи записей в базе. Старые записи без ключа показываются как есть.
function notifText(n) {
  if (!n.key) return n.text || '';
  const data = n.data || {};
  const params = { ...data };
  if (n.key === 'notif.mark_critical' && data.type) params.type = markTypeLabel(data.type);
  const text = t(n.key, params);
  return text === n.key ? n.text || '' : text;
}

function notifDropdownHtml() {
  if (!state.notifications.length) {
    return `<div class="dropdown__head"><strong>${esc(
      t('notif.title')
    )}</strong></div><div class="empty">${esc(t('notif.empty'))}</div>`;
  }
  return `
    <div class="dropdown__head">
      <strong>${esc(t('notif.title'))}</strong>
      <button class="btn btn--ghost btn--sm" id="notif-read-all">${esc(t('notif.read_all'))}</button>
    </div>
    <ul class="list">
      ${state.notifications
        .map(
          (n) => `
        <li class="${n.read ? '' : 'notif is-unread'}">
          <div class="notif">
            <div class="row__main">
              <div>${esc(notifText(n))}</div>
              <div class="row__meta"><span>${esc(relativeLabel(n.created_at))}</span><span>${esc(fmtDateTime(n.created_at))}</span></div>
            </div>
            ${n.read ? '' : `<span class="notif__dot" title="${esc(t('notif.new'))}"></span>`}
          </div>
        </li>`
        )
        .join('')}
    </ul>`;
}

async function loadNotifications() {
  try {
    const items = await listNotifications();
    state.notifications = items;
    state.unread = items.filter((n) => !n.read).length;
  } catch (err) {
    state.notifications = [];
    state.unread = 0;
  }
}

function updateBellBadge() {
  const badge = document.getElementById('bell-badge');
  if (!badge) return;
  badge.textContent = String(state.unread);
  badge.hidden = state.unread === 0;
  const dd = document.getElementById('notif-dropdown');
  if (dd && !dd.hidden) dd.innerHTML = notifDropdownHtml();
}

function wireBell() {
  const btn = document.getElementById('bell-btn');
  const dd = document.getElementById('notif-dropdown');
  if (!btn || !dd) return;

  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const willOpen = dd.hidden;
    if (willOpen) {
      dd.innerHTML = skeletonList(3);
      dd.hidden = false;
      await loadNotifications();
      dd.innerHTML = notifDropdownHtml();
      updateBellBadge();
      wireNotifActions(dd);
    } else {
      dd.hidden = true;
    }
  });
}

// Закрытие списка уведомлений по клику вне его. Обработчик навешивается один раз.
function closeNotificationsOnOutsideClick(e) {
  const dd = document.getElementById('notif-dropdown');
  const btn = document.getElementById('bell-btn');
  if (!dd || dd.hidden) return;
  if (!dd.contains(e.target) && e.target !== btn && !btn.contains(e.target)) dd.hidden = true;
}

function wireNotifActions(dd) {
  const readAll = dd.querySelector('#notif-read-all');
  if (readAll) {
    readAll.addEventListener('click', async () => {
      try {
        await markAllNotificationsRead();
        await loadNotifications();
        dd.innerHTML = notifDropdownHtml();
        updateBellBadge();
        wireNotifActions(dd);
      } catch (err) {
        toast(describeError(err), 'error');
      }
    });
  }

  dd.querySelectorAll('li.is-unread').forEach((li) => {
    li.addEventListener('click', async () => {
      const idx = Array.from(dd.querySelectorAll('li.is-unread')).indexOf(li);
      const unread = state.notifications.filter((n) => !n.read);
      const target = unread[idx];
      if (!target) return;
      try {
        await markNotificationRead(target.id);
        await loadNotifications();
        dd.innerHTML = notifDropdownHtml();
        updateBellBadge();
        wireNotifActions(dd);
      } catch (err) {
        toast(describeError(err), 'error');
      }
    });
  });
}

async function startNotificationWatch() {
  await loadNotifications();
  updateBellBadge();
  if (notifUnsubscribe) return;
  notifUnsubscribe = subscribeToNotifications(state.profile.id, async () => {
    const before = state.unread;
    await loadNotifications();
    updateBellBadge();
    if (state.unread > before) {
      const last = state.notifications.find((n) => !n.read);
      if (last) toast(notifText(last), 'info');
    }
  });
}

// ---------- Загрузка состояния ----------
async function loadProfile() {
  if (!state.session) {
    state.profile = null;
    return;
  }
  state.email = state.session.user.email || '';
  state.profile = await getProfile(state.session.user.id);
  if (!state.profile) {
    // Профиль ещё не создан триггером: ждём короткое время и пробуем снова.
    await new Promise((r) => setTimeout(r, 600));
    state.profile = await getProfile(state.session.user.id);
  }
  try {
    const groups = await listGroups();
    state.myGroupIds = new Set(groups.map((g) => g.id));
  } catch (err) {
    state.myGroupIds = new Set();
  }
}

async function reloadProfileAndRender() {
  await loadProfile();
  await render();
}

// ---------- Рендер ----------
async function render() {
  if (rendering) {
    rerenderQueued = true;
    return;
  }
  rendering = true;
  try {
    cleanups.forEach((fn) => {
      try {
        fn();
      } catch (err) {
        /* чистка не критична */
      }
    });
    cleanups = [];

    if (!isConfigured) {
      renderConfigScreen();
      return;
    }

    const route = currentRoute();
    const match = ROUTES[route.path];

    if (!match) {
      if (!state.session && (route.path === '/' || route.path === '')) {
        navigate('/login');
        return;
      }
      if (state.session) {
        renderNotFound();
      } else {
        navigate('/login');
      }
      return;
    }

    if (!state.session) {
      if (!match.public) {
        navigate('/login');
        return;
      }
      app.innerHTML = `
        <div class="app">
          <header class="topbar">
            <div class="topbar__inner">
              <a class="logo" href="#/login">
                <img src="/logo.png" width="24" height="24" alt="" style="vertical-align: middle; margin-right: 8px; border-radius: 6px;" />
                AltynFarmHub
              </a>
              <div class="spacer"></div>
              ${langSwitchHtml()}
            </div>
          </header>
          <main class="main">${match.view.render({ query: route.query, profile: null })}</main>
          ${footerHtml()}
        </div>`;
      if (match.view.mount) {
        match.view.mount(app, {
          profile: null,
          email: '',
          query: route.query,
          cleanups,
          myGroupIds: new Set(),
          refresh: render,
        });
      }
      return;
    }

    if (route.path === '/login' || route.path === '/register') {
      navigate('/');
      return;
    }

    if (!state.profile) {
      app.innerHTML = `<div class="boot"><div class="boot__logo">AltynFarmHub</div><div class="boot__text">${esc(
        t('boot.loading_profile')
      )}</div></div>`;
      await loadProfile();
      if (!state.profile) {
        toast(t('boot.profile_error'), 'error');
        await supabase.auth.signOut();
        return;
      }
    }

    const ctx = ctxFor(route.query);
    app.innerHTML = shellHtml(route, match.view.render(ctx), match.view.title ? t(match.view.title) : '');
    wireSidebar();
    wireBell();
    await startNotificationWatch();

    if (match.view.mount) {
      await match.view.mount(app, ctx);
    }
  } finally {
    rendering = false;
    if (rerenderQueued) {
      rerenderQueued = false;
      render();
    }
  }
}

// ---------- PWA ----------
// Регистрируем service worker только в production-сборке: в dev он мешает hot-reload
// и не нужен. Именно наличие service worker даёт браузеру право показать «Установить».
function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* офлайн-режим не критичен для работы кабинета */
    });
  });
}

// ---------- Старт ----------
async function boot() {
  initI18n();
  registerServiceWorker();

  // Переключение языка: кнопки RU/KZ рендерятся в шапке и на публичных страницах.
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-lang]');
    if (btn) setLang(btn.dataset.lang);
  });
  onLangChange(() => render());

  if (!isConfigured) {
    renderConfigScreen();
    onRouteChange(render);
    return;
  }

  const { data } = await supabase.auth.getSession();
  state.session = data.session;
  if (state.session) {
    try {
      await loadProfile();
    } catch (err) {
      toast(describeError(err), 'error');
    }
  }

  window.__altynRefreshAuth = async () => {
    const { data: fresh } = await supabase.auth.getSession();
    state.session = fresh.session;
    if (state.session) {
      try {
        await loadProfile();
      } catch (err) {
        toast(describeError(err), 'error');
      }
    } else {
      state.profile = null;
      state.notifications = [];
      state.unread = 0;
      if (notifUnsubscribe) {
        notifUnsubscribe();
        notifUnsubscribe = null;
      }
    }
    await render();
  };

  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
      window.__altynRefreshAuth();
    }
  });

  onRouteChange(render);
  document.addEventListener('click', closeNotificationsOnOutsideClick);
  await render();
}

boot().catch((err) => {
  app.innerHTML = `<div class="boot"><div class="boot__text">${esc(
    t('boot.error', { message: describeError(err) })
  )}</div></div>`;
});
