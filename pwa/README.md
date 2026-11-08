# AltynFarmHub PWA

Рабочий кабинет команды фермерского хозяйства (Казахстан). Установка на телефон, работа в поле
даже при плохой связи, ИИ-помощник на Gemini.

## Стек

- Vite + React 18 + TypeScript + Tailwind CSS
- `vite-plugin-pwa` (манифест + service worker, офлайн-кэш и очередь изменений)
- Supabase: Auth, Postgres, Row Level Security, Storage, Edge Functions
- Gemini через Edge Function `ai-assistant` (ключ только в секретах Supabase)
- Leaflet + OpenStreetMap для карты полей

## Роли

| Роль | Доступ |
| --- | --- |
| Фермер | видит всё, управляет полями и ролями сотрудников |
| Технолог | планирует работы, культуры, нормы внесения |
| Тракторист | видит свои задачи, отмечает выполнение, добавляет заметки и фото |
| Кладовщик | склад: семена, удобрения, ГСМ, запчасти; приход и расход |
| Логист | техника, рейсы, график вывоза урожая |

Доступ ограничен политиками RLS на уровне базы данных, а не только интерфейсом.

## Структура

```
pwa/
├─ public/                иконки PWA, favicon, _redirects (Netlify)
├─ src/
│  ├─ components/         AppLayout, FieldsMap, ui
│  ├─ hooks/              useAuth, useOnline, useToast, useInstallPrompt, useLoad
│  ├─ lib/                supabase, api, db (IndexedDB), offlineQueue, format, types
│  └─ pages/              Login, Dashboard, Fields, Tasks, Inventory, Machines, Assistant, Journal, Users
├─ .env.example
└─ vite.config.ts
```

Миграции и Edge Function лежат в корневом `supabase/` репозитория, рядом с существующими
`0001`–`0008`:

```
supabase/
├─ migrations/            0009_pwa_modules.sql (модули + RLS), 0010_pwa_seed.sql (демо-данные)
└─ functions/ai-assistant/index.ts
```

## Запуск

```bash
cd pwa
npm install
cp .env.example .env     # Windows: copy .env.example .env
npm run dev              # http://localhost:5174
```

В `.env` укажите публичные значения из панели Supabase (Settings → API):

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
```

Секретный ключ Gemini в `.env` не нужен и на клиент не попадает.

## Настройка Supabase

Миграции аддитивные: применяются к существующему проекту, ничего не пересоздают.
Команды выполняются из корня репозитория.

```bash
supabase link --project-ref <project-ref>
supabase db push                       # применит 0009 и 0010
```

Демо-данные из `0010` требуют профили из `0003` (демо-аккаунты). Если их нет, добавьте
пользователей обычной регистрацией, затем повторите `0010`.

Без CLI миграции можно применить вручную: панель Supabase → SQL Editor → вставить содержимое
`supabase/migrations/0009_pwa_modules.sql`, выполнить, затем так же `0010_pwa_seed.sql`.

Секрет для ИИ и деплой функции (из корня репозитория):

```bash
supabase secrets set GEMINI_API_KEY=<ключ> --project-ref <project-ref>
# при необходимости: supabase secrets set GEMINI_MODEL=gemini-3.5-flash

supabase functions deploy ai-assistant --project-ref <project-ref>
```

Демо-доступ (пароль `demo1234`): `farmer@altynfarm.demo`, `tech@altynfarm.demo`,
`tractor@altynfarm.demo`, `store@altynfarm.demo`.

## Сборка и деплой

```bash
cd pwa
npm run build            # tsc --noEmit && vite build
npm run preview
```

HTTPS обязателен: без него браузер не установит приложение и не зарегистрирует service worker.

### Vercel

1. Импортируйте репозиторий, укажите корень проекта `pwa`.
2. Framework preset: Vite. Build `npm run build`, output `dist`.
3. Добавьте переменные окружения `VITE_SUPABASE_URL` и `VITE_SUPABASE_ANON_KEY`.
4. SPA-роутинг уже настроен в `vercel.json`.

### Netlify

1. Base directory: `pwa`. Build `npm run build`, publish `dist`.
2. Переменные окружения — те же.
3. SPA-роутинг обеспечен файлом `public/_redirects`.

## PWA и офлайн

- Манифест: `name` «AltynFarmHub», `short_name` «AltynFarm», `display: standalone`, `lang: ru`,
  тема — тёмно-зелёный/золотой. Иконки 192/512 и maskable.
- Кнопка «Установить приложение» появляется через событие `beforeinstallprompt`.
- Баннер «Доступна новая версия» появляется при обновлении service worker.
- Чтения кэшируются в IndexedDB, поэтому последние данные хозяйства открываются офлайн.
- Изменения (статусы задач, складские операции, заметки) при отсутствии сети попадают в
  офлайн-очередь и отправляются автоматически при появлении связи. Индикатор очереди — в шапке.
- Кэш сетевых запросов к Supabase: NetworkFirst для REST, CacheFirst для Storage.
