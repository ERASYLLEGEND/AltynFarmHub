// Роли и конфигурация журнала по ролям.

export const ROLES = {
  tractorist: {
    name: 'Тракторист',
    start: 'Задачи на сегодня, журнал простоев и заправок.',
  },
  technologist: {
    name: 'Технолог',
    start: 'График обработок, журнал влажности и температуры.',
  },
  storekeeper: {
    name: 'Кладовщик',
    start: 'Температура и влажность по камерам, учет потерь с причиной.',
  },
  farmer: {
    name: 'Фермер',
    start: 'База работников, группы, сводка задач команды.',
  },
  logistic: {
    name: 'Логист',
    start: 'Маршрут на день, статусы доставок.',
  },
};

export const ROLE_KEYS = Object.keys(ROLES);

export function roleName(key) {
  return (ROLES[key] && ROLES[key].name) || 'Не указана';
}

// Отображаемое название роли: администратор показывается как «Администратор»,
// а не как рабочая роль профиля.
export function roleLabel(profile) {
  if (profile && profile.is_admin) return 'Администратор';
  return roleName(profile && profile.role);
}

// Типы записей журнала по ролям.
// min/max - норма: значения вне диапазона подсвечиваются предупреждением.
export const JOURNAL_TYPES = {
  tractorist: [
    { key: 'downtime', label: 'Простой', kind: 'number', unit: 'ч', min: 0, max: 2, hint: 'Норма до 2 часов' },
    { key: 'refuel', label: 'Заправка', kind: 'number', unit: 'л', min: 20, max: 300, hint: 'Рабочий диапазон 20-300 л' },
    { key: 'work_done', label: 'Выполненная работа', kind: 'text' },
  ],
  technologist: [
    { key: 'treatment', label: 'Обработка', kind: 'text' },
    { key: 'humidity', label: 'Влажность зерна', kind: 'number', unit: '%', min: 12, max: 14.5, hint: 'Норма 12-14.5 %' },
    { key: 'temperature', label: 'Температура', kind: 'number', unit: 'C', min: -5, max: 25, hint: 'Норма -5..25 C' },
  ],
  storekeeper: [
    { key: 'chamber_temperature', label: 'Температура камеры', kind: 'number', unit: 'C', min: 0, max: 8, hint: 'Норма 0-8 C' },
    { key: 'chamber_humidity', label: 'Влажность камеры', kind: 'number', unit: '%', min: 60, max: 90, hint: 'Норма 60-90 %' },
    { key: 'loss', label: 'Потери', kind: 'number', unit: 'кг', min: 0, max: 50, hint: 'Норма до 50 кг за смену' },
    { key: 'loss_reason', label: 'Причина потерь', kind: 'text' },
  ],
  farmer: [
    { key: 'field_note', label: 'Заметка по полю', kind: 'text' },
    { key: 'fuel_total', label: 'Расход топлива', kind: 'number', unit: 'л', min: 0, max: 500, hint: 'Ориентир до 500 л в сутки' },
  ],
  logistic: [
    { key: 'route', label: 'Маршрут дня', kind: 'text' },
    { key: 'delivery_status', label: 'Статус доставки', kind: 'text' },
    { key: 'mileage', label: 'Пробег', kind: 'number', unit: 'км', min: 0, max: 600, hint: 'Ориентир до 600 км в день' },
  ],
};

export function journalTypes(role) {
  return JOURNAL_TYPES[role] || JOURNAL_TYPES.farmer;
}

export function journalType(role, key) {
  return journalTypes(role).find((t) => t.key === key) || null;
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

// Стартовые задачи по ролям (демо-подсказки на экране роли, не данные БД).
export const ROLE_HINTS = {
  tractorist: [
    'Проверить график обработок на смену и наличие топлива в баке.',
    'Каждый простой дольше 2 часов фиксировать в журнале с причиной.',
  ],
  technologist: ['Сверить график обработок и погодное окно.', 'Влажность выше 14.5 % фиксировать как отклонение.'],
  storekeeper: ['Обойти камеры и записать температуру и влажность.', 'Потери фиксировать с указанием причины.'],
  farmer: ['Проверить состав групп и распределение задач на день.', 'Отметить выполненные задачи, чтобы видеть сводку команды.'],
  logistic: ['Собрать маршрут дня и подтвердить статусы доставок.', 'Отметить пробег за смену.'],
};
