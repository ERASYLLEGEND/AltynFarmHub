// Типы данных AltynFarmHub PWA.

export type Role = 'farmer' | 'technologist' | 'tractorist' | 'storekeeper' | 'logistic';

export const ROLES: Role[] = ['farmer', 'technologist', 'tractorist', 'storekeeper', 'logistic'];

export const ROLE_LABELS: Record<Role, string> = {
  farmer: 'Фермер',
  technologist: 'Технолог',
  tractorist: 'Тракторист',
  storekeeper: 'Кладовщик',
  logistic: 'Логист'
};

export interface Profile {
  id: string;
  name: string;
  role: Role;
  is_admin?: boolean;
}

export interface Field {
  id: string;
  name: string;
  crop: string;
  color: string;
  area_ha: number | null;
  geometry: GeoPolygon | null;
  created_by: string | null;
  created_at?: string;
}

export interface GeoPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

export type TaskStatus = 'new' | 'in_progress' | 'done';

export interface Task {
  id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  assignee_id: string | null;
  field_id: string | null;
  status: TaskStatus;
  photo_path: string | null;
  created_by: string | null;
  created_at: string;
  updated_at?: string;
  assignee?: Pick<Profile, 'id' | 'name' | 'role'> | null;
  field?: Pick<Field, 'id' | 'name' | 'crop'> | null;
}

export type InventoryCategory = 'seeds' | 'fertilizer' | 'fuel' | 'spare' | 'other';

export interface InventoryItem {
  id: string;
  name: string;
  category: InventoryCategory;
  unit: string;
  quantity: number;
  min_quantity: number;
}

export interface InventoryMovement {
  id: string;
  item_id: string;
  kind: 'in' | 'out';
  quantity: number;
  note: string | null;
  created_by: string | null;
  created_at: string;
  item?: Pick<InventoryItem, 'id' | 'name' | 'unit'> | null;
}

export type MachineKind = 'tractor' | 'combine' | 'truck' | 'trailer' | 'other';
export type MachineStatus = 'idle' | 'working' | 'repair';

export interface Machine {
  id: string;
  name: string;
  kind: MachineKind;
  plate: string | null;
  status: MachineStatus;
  note: string | null;
}

export type TripStatus = 'planned' | 'in_progress' | 'done';

export interface Trip {
  id: string;
  machine_id: string | null;
  driver_id: string | null;
  task_id: string | null;
  cargo: string | null;
  from_place: string | null;
  to_place: string | null;
  planned_at: string | null;
  status: TripStatus;
  created_by?: string | null;
  created_at?: string;
  machine?: Pick<Machine, 'id' | 'name' | 'plate'> | null;
  driver?: Pick<Profile, 'id' | 'name'> | null;
}

export interface FarmEvent {
  id: string;
  field_id: string | null;
  task_id: string | null;
  actor_id: string | null;
  type: string;
  text: string | null;
  created_at: string;
  actor?: Pick<Profile, 'id' | 'name' | 'role'> | null;
  field?: Pick<Field, 'id' | 'name'> | null;
}

export const CROP_LABELS: Record<string, string> = {
  wheat: 'Пшеница',
  barley: 'Ячмень',
  rapeseed: 'Рапс',
  flax: 'Лён',
  sunflower: 'Подсолнечник',
  corn: 'Кукуруза',
  other: 'Другое'
};

export const CROP_COLORS: Record<string, string> = {
  wheat: '#c9a227',
  barley: '#8a9a5b',
  rapeseed: '#d4a23a',
  flax: '#6b8e9f',
  sunflower: '#b98a2c',
  corn: '#2f7a52',
  other: '#5b655e'
};

export const INVENTORY_CATEGORY_LABELS: Record<InventoryCategory, string> = {
  seeds: 'Семена',
  fertilizer: 'Удобрения',
  fuel: 'ГСМ',
  spare: 'Запчасти',
  other: 'Прочее'
};

export const MACHINE_KIND_LABELS: Record<MachineKind, string> = {
  tractor: 'Трактор',
  combine: 'Комбайн',
  truck: 'Грузовик',
  trailer: 'Прицеп',
  other: 'Другое'
};

export const MACHINE_STATUS_LABELS: Record<MachineStatus, string> = {
  idle: 'Свободна',
  working: 'В работе',
  repair: 'В ремонте'
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  new: 'Новая',
  in_progress: 'В работе',
  done: 'Готово'
};

export const TRIP_STATUS_LABELS: Record<TripStatus, string> = {
  planned: 'Запланирован',
  in_progress: 'В пути',
  done: 'Завершён'
};
