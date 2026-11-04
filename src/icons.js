// Набор простых inline SVG. Без сторонних библиотек и без эмодзи.

const wrap = (inner, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;

export const icons = {
  home: (s) => wrap('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.8V21h14V9.8"/><path d="M10 21v-6h4v6"/>', s),
  clipboard: (s) =>
    wrap('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 10h6"/><path d="M9 14h4"/>', s),
  notebook: (s) =>
    wrap('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v18"/><path d="M12 8h4"/><path d="M12 12h4"/>', s),
  chat: (s) => wrap('<path d="M20 15a2 2 0 0 1-2 2H8l-4 3V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/>', s),
  map: (s) =>
    wrap('<path d="M9 3 3 5v16l6-2 6 2 6-2V3l-6 2z"/><path d="M9 3v16"/><path d="M15 5v16"/>', s),
  leaf: (s) => wrap('<path d="M4 20c0-8 6-14 16-15 0 10-5 15-13 15"/><path d="M4 20c3-5 7-8 12-9"/>', s),
  users: (s) =>
    wrap('<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 5.5a3.2 3.2 0 0 1 0 6.4"/><path d="M17.5 20a6 6 0 0 0-2-4.5"/>', s),
  user: (s) => wrap('<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>', s),
  bell: (s) =>
    wrap('<path d="M18 15V10a6 6 0 1 0-12 0v5l-1.5 3h15z"/><path d="M10 20a2 2 0 0 0 4 0"/>', s),
  plus: (s) => wrap('<path d="M12 5v14"/><path d="M5 12h14"/>', s),
  check: (s) => wrap('<path d="M4 12.5 9.5 18 20 6.5"/>', s),
  close: (s) => wrap('<path d="M6 6l12 12"/><path d="M18 6 6 18"/>', s),
  send: (s) => wrap('<path d="M4 12 20 4l-7 16-2.5-6.5z"/>', s),
  trash: (s) =>
    wrap('<path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6"/><path d="M14 11v6"/>', s),
  logout: (s) =>
    wrap('<path d="M15 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h9"/><path d="M18 12H9"/><path d="M15 8.5 18.5 12 15 15.5"/>', s),
  warning: (s) =>
    wrap('<path d="M12 4 2.5 20h19z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.4" r="0.6" fill="currentColor"/>', s),
  layers: (s) =>
    wrap('<path d="M12 3 3 7.5l9 4.5 9-4.5z"/><path d="M3 12.5 12 17l9-4.5"/><path d="M3 17 12 21.5 21 17"/>', s),
  info: (s) => wrap('<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.8" r="0.6" fill="currentColor"/>', s),
  calendar: (s) =>
    wrap('<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 9h16"/><path d="M8 3v4"/><path d="M16 3v4"/>', s),
  add_user: (s) =>
    wrap('<circle cx="10" cy="8" r="3.2"/><path d="M3 20a7 7 0 0 1 13-3.8"/><path d="M18 13v6"/><path d="M15 16h6"/>', s),
  chart: (s) =>
    wrap('<path d="M4 20V4"/><path d="M4 20h16"/><rect x="7" y="12" width="3" height="5" rx="0.6"/><rect x="12" y="8" width="3" height="9" rx="0.6"/><rect x="17" y="5" width="3" height="12" rx="0.6"/>', s),
  download: (s) =>
    wrap('<path d="M12 4v10"/><path d="M8 10.5 12 14.5 16 10.5"/><path d="M5 19h14"/>', s),
  shield: (s) =>
    wrap('<path d="M12 3 5 6v5.5c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6Z"/><path d="m9 12 2 2 4-4"/>', s),
  menu: (s) => wrap('<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/>', s),
  panel: (s) =>
    wrap('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M10 4v16"/><path d="M6.5 9.5h1"/><path d="M6.5 14.5h1"/>', s),
  pencil: (s) =>
    wrap('<path d="M4 20h4l10-10-4-4L4 16z"/><path d="M14.5 5.5 18 2l4 4-3.5 3.5"/>', s),
  droplet: (s) =>
    wrap('<path d="M12 3.5c3 3.4 5 6.3 5 9a5 5 0 0 1-10 0c0-2.7 2-5.6 5-9z"/>', s),
  file: (s) =>
    wrap('<path d="M6 3h7l5 5v13H6z"/><path d="M13 3v5h5"/>', s),
  pin: (s) =>
    wrap('<path d="M12 21c4-4.2 6-7.3 6-10a6 6 0 1 0-12 0c0 2.7 2 5.8 6 10z"/><circle cx="12" cy="11" r="2.2"/>', s),
  camera: (s) =>
    wrap('<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/>', s),
};

export function icon(name, size) {
  const fn = icons[name] || icons.info;
  return fn(size);
}
