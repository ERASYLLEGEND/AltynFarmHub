// Роли и конфигурация журнала по ролям.

import { t } from './i18n.js';

// Список ролей без текстов: подписи берутся из словаря по ключу role.<key>.
export const ROLES = {
  tractorist: {},
  technologist: {},
  storekeeper: {},
  farmer: {},
  logistic: {},
};

export const ROLE_KEYS = Object.keys(ROLES);

export function roleName(key) {
  return ROLES[key] ? t(`role.${key}`) : t('role.unknown');
}

// Стартовое описание роли для карточек выбора.
export function roleStart(key) {
  return ROLES[key] ? t(`role.${key}.start`) : '';
}

// Отображаемое название роли: администратор показывается как «Администратор»,
// а не как рабочая роль профиля.
export function roleLabel(profile) {
  if (profile && profile.is_admin) return t('role.admin');
  return roleName(profile && profile.role);
}

// Типы записей журнала по ролям.
// min/max - норма: значения вне диапазона подсвечиваются предупреждением.
// label/unit/hint хранятся как ключи перевода и подставляются в journalTypes().
const JOURNAL_TYPES = {
  tractorist: [
    { key: 'downtime', label: 'journal.type.downtime', kind: 'number', unit: 'unit.h', min: 0, max: 2, hint: 'journal.hint.downtime' },
    { key: 'refuel', label: 'journal.type.refuel', kind: 'number', unit: 'unit.l', min: 20, max: 300, hint: 'journal.hint.refuel' },
    { key: 'work_done', label: 'journal.type.work_done', kind: 'text' },
  ],
  technologist: [
    { key: 'treatment', label: 'journal.type.treatment', kind: 'text' },
    { key: 'humidity', label: 'journal.type.humidity', kind: 'number', unit: 'unit.pct', min: 12, max: 14.5, hint: 'journal.hint.humidity' },
    { key: 'temperature', label: 'journal.type.temperature', kind: 'number', unit: 'unit.c', min: -5, max: 25, hint: 'journal.hint.temperature' },
  ],
  storekeeper: [
    { key: 'chamber_temperature', label: 'journal.type.chamber_temperature', kind: 'number', unit: 'unit.c', min: 0, max: 8, hint: 'journal.hint.chamber_temperature' },
    { key: 'chamber_humidity', label: 'journal.type.chamber_humidity', kind: 'number', unit: 'unit.pct', min: 60, max: 90, hint: 'journal.hint.chamber_humidity' },
    { key: 'loss', label: 'journal.type.loss', kind: 'number', unit: 'unit.kg', min: 0, max: 50, hint: 'journal.hint.loss' },
    { key: 'loss_reason', label: 'journal.type.loss_reason', kind: 'text' },
  ],
  farmer: [
    { key: 'field_note', label: 'journal.type.field_note', kind: 'text' },
    { key: 'fuel_total', label: 'journal.type.fuel_total', kind: 'number', unit: 'unit.l', min: 0, max: 500, hint: 'journal.hint.fuel_total' },
  ],
  logistic: [
    { key: 'route', label: 'journal.type.route', kind: 'text' },
    { key: 'delivery_status', label: 'journal.type.delivery_status', kind: 'text' },
    { key: 'mileage', label: 'journal.type.mileage', kind: 'number', unit: 'unit.km', min: 0, max: 600, hint: 'journal.hint.mileage' },
  ],
};

function translateType(type) {
  return {
    ...type,
    label: t(type.label),
    unit: type.unit ? t(type.unit) : '',
    hint: type.hint ? t(type.hint) : '',
  };
}

export function journalTypes(role) {
  return (JOURNAL_TYPES[role] || JOURNAL_TYPES.farmer).map(translateType);
}

export function journalType(role, key) {
  const found = (JOURNAL_TYPES[role] || JOURNAL_TYPES.farmer).find((type) => type.key === key);
  return found ? translateType(found) : null;
}

// Проверка значения на выход из нормы.
export function isOutOfNorm(type, value) {
  if (!type || type.kind !== 'number') return false;
  if (value === null || value === undefined || value === '') return false;
  const num = Number(value);
  if (Number.isNaN(num)) return false;
  if (type.min !== undefined && num < type.min) return true;
  if (type.max !== undefined && num > type.max) return true;
  return false;
}

// Стартовые подсказки по ролям (демо-подсказки на экране роли, не данные БД).
export const ROLE_HINTS = {
  tractorist: ['role.hint.tractorist.1', 'role.hint.tractorist.2'],
  technologist: ['role.hint.technologist.1', 'role.hint.technologist.2'],
  storekeeper: ['role.hint.storekeeper.1', 'role.hint.storekeeper.2'],
  farmer: ['role.hint.farmer.1', 'role.hint.farmer.2'],
  logistic: ['role.hint.logistic.1', 'role.hint.logistic.2'],
};
