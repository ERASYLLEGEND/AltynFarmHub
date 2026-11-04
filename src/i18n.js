// Простая i18n без внешних библиотек.
// Словари ru/kk лежат в src/locales/*.json и имеют одинаковый набор ключей.
// Переключение языка мгновенное: меняется <html lang> и вызываются подписчики,
// которые перерисовывают интерфейс через t().

import ru from './locales/ru.json';
import kk from './locales/kk.json';

export const LANGS = ['ru', 'kk'];
const FALLBACK = 'ru';
const STORAGE_KEY = 'altyn_lang';

const DICTS = { ru, kk };
const INTL_LOCALE = { ru: 'ru-RU', kk: 'kk-KZ' };

let current = FALLBACK;
const listeners = new Set();

function isSupported(lang) {
  return LANGS.includes(lang);
}

function detectLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && isSupported(saved)) return saved;
  } catch (err) {
    /* localStorage недоступен - используем язык браузера */
  }
  // Если браузер на казахском, предлагаем казахский по умолчанию.
  const prefs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
  for (const pref of prefs) {
    if (String(pref).toLowerCase().startsWith('kk')) return 'kk';
  }
  return FALLBACK;
}

function lookup(lang, key) {
  const dict = DICTS[lang];
  if (!dict) return undefined;
  return Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : undefined;
}

// Выбор формы множественного числа по правилам выбранной локали.
function pluralForm(value, count, lang) {
  let rule = 'other';
  try {
    rule = new Intl.PluralRules(INTL_LOCALE[lang] || 'ru-RU').select(Number(count));
  } catch (err) {
    rule = 'other';
  }
  if (value[rule] !== undefined) return value[rule];
  if (value.other !== undefined) return value.other;
  if (value[FALLBACK] !== undefined) return value[FALLBACK];
  return undefined;
}

function interpolate(str, params) {
  if (!params) return str;
  return str.replace(/\{(\w+)\}/g, (match, name) => (params[name] !== undefined ? String(params[name]) : match));
}

// t('ключ') или t('ключ', { name: 'Иван', count: 3 }).
// Поддерживает {placeholder} и формы множественного числа (объект в словаре).
export function t(key, params) {
  let value = lookup(current, key);
  let source = current;
  if (value === undefined) {
    value = lookup(FALLBACK, key);
    source = FALLBACK;
  }
  if (value === undefined) return key;

  if (value && typeof value === 'object') {
    if (!params || params.count === undefined) return key;
    value = pluralForm(value, params.count, source);
  }
  if (typeof value !== 'string') return key;
  return interpolate(value, params);
}

export function getLang() {
  return current;
}

// Локаль для Intl: даты, время, числа.
export function locale() {
  return INTL_LOCALE[current] || 'ru-RU';
}

export function fmtNumber(value, options) {
  const num = Number(value);
  if (Number.isNaN(num)) return value === null || value === undefined ? '' : String(value);
  try {
    return new Intl.NumberFormat(locale(), options).format(num);
  } catch (err) {
    return String(num);
  }
}

export function setLang(lang) {
  if (!isSupported(lang) || lang === current) return;
  current = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch (err) {
    /* localStorage недоступен */
  }
  applyLangAttr();
  listeners.forEach((fn) => {
    try {
      fn(lang);
    } catch (err) {
      /* подписчик не критичен */
    }
  });
}

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function applyLangAttr() {
  document.documentElement.lang = current;
}

// Вызывается один раз при старте приложения.
export function initI18n() {
  current = detectLang();
  applyLangAttr();
  return current;
}
