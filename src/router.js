// Простой hash-роутер без зависимостей.

export function currentRoute() {
  const raw = decodeURI(location.hash.replace(/^#/, '')) || '/';
  const [path, queryString] = raw.split('?');
  return {
    path: path || '/',
    query: new URLSearchParams(queryString || ''),
  };
}

export function navigate(path) {
  if (currentRoute().path === path && location.hash) return;
  location.hash = path;
}

export function onRouteChange(handler) {
  window.addEventListener('hashchange', handler);
  return () => window.removeEventListener('hashchange', handler);
}

// Перехватываем клики по внутренним ссылкам, чтобы работал текст ссылки и Ctrl+клик не ломался.
export function linkTo(path, text, className = '') {
  const cls = className ? ` class="${className}"` : '';
  return `<a href="#${path}"${cls}>${text}</a>`;
}
