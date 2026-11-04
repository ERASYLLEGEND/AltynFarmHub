// Справочники полей, меток, полива и документов.
// Подписи берутся из словаря по ключу, поэтому здесь только ключи и цвета.

import { t } from './i18n.js';

// Культуры: цвет контура зависит от культуры.
export const CROPS = [
  { key: 'wheat', color: '#1c6b3c' },
  { key: 'barley', color: '#d99a2b' },
  { key: 'rapeseed', color: '#b8860b' },
  { key: 'flax', color: '#7c877e' },
  { key: 'sunflower', color: '#c9772a' },
  { key: 'corn', color: '#5f8c3a' },
  { key: 'other', color: '#6b7a70' },
];

const CROP_MAP = Object.fromEntries(CROPS.map((c) => [c.key, c]));

export function cropColor(key) {
  return (CROP_MAP[key] || CROP_MAP.other).color;
}

export function cropLabel(key) {
  return CROP_MAP[key] ? t(`crop.${key}`) : t('crop.other');
}

// Типы меток на карте.
export const MARK_TYPES = [
  { key: 'pests', color: '#8a5a0b' },
  { key: 'gully', color: '#6b4a0b' },
  { key: 'weeds', color: '#4f7a5a' },
  { key: 'other', color: '#5b655e' },
];

const MARK_TYPE_MAP = Object.fromEntries(MARK_TYPES.map((m) => [m.key, m]));

export function markTypeColor(key) {
  return (MARK_TYPE_MAP[key] || MARK_TYPE_MAP.other).color;
}

export function markTypeLabel(key) {
  return MARK_TYPE_MAP[key] ? t(`mark.type.${key}`) : t('mark.type.other');
}

// Серьёзность метки: цвет маркера и подсветка карточки.
export const MARK_SEVERITIES = [
  { key: 'low', color: '#4f7a5a' },
  { key: 'medium', color: '#b8860b' },
  { key: 'critical', color: '#b3261e' },
];

const SEVERITY_MAP = Object.fromEntries(MARK_SEVERITIES.map((s) => [s.key, s]));

export function severityColor(key) {
  return (SEVERITY_MAP[key] || SEVERITY_MAP.low).color;
}

export function severityLabel(key) {
  return SEVERITY_MAP[key] ? t(`mark.severity.${key}`) : t('mark.severity.low');
}

// Способы полива.
export const IRRIGATION_METHODS = ['sprinkler', 'drip', 'flood', 'other'];

export function irrigationMethodLabel(key) {
  return IRRIGATION_METHODS.includes(key) ? t(`irrigation.method.${key}`) : t('irrigation.method.other');
}

// Категории документов. «Договор» доступен только фермеру.
export const DOC_CATEGORIES = ['contract', 'insurance', 'certificate', 'permit', 'invoice', 'other'];

export function docCategoryLabel(key) {
  return DOC_CATEGORIES.includes(key) ? t(`documents.category.${key}`) : t('documents.category.other');
}

// Срок действия документа: просрочен или истекает в пределах 30/7 дней.
export function expiryState(expiresAt) {
  if (!expiresAt) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) return null;
  const days = Math.round((date.getTime() - today.getTime()) / 86400000);
  if (days < 0) return { level: 'expired', days };
  if (days <= 7) return { level: 'soon', days };
  if (days <= 30) return { level: 'warning', days };
  return null;
}
