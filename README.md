# Paldoxsuv — Promo Site, Discord OAuth & Email Magic Link (Supabase)

Статический сайт survival-проекта **Paldoxsuv**, готовый к публикации в корне **GitHub Pages**, с авторизацией через **Supabase Auth**:
- **Discord OAuth2 (PKCE)** — основной вход;
- **Email Magic Link (`signInWithOtp`)** — компактная форма с feature flag `emailEnabled` и таймером от повторной отправки (60 с).

SDK `@supabase/supabase-js` зафиксирован на проверенной версии **`2.121.0`** и хостится локально в `vendor/supabase-2.121.0.umd.js` (SHA-256: `4ec3b7e87b1e41c3b11e62ff3a5a066bb8f35cc18a9f06ea97e03ed58952b782`) — без динамического `@2` и без внешней CDN-зависимости в рантайме.

## Структура проекта

```text
paldoxsuv-site/
├── .nojekyll               # Отключает Jekyll на GitHub Pages
├── index.html              # Промо-страница и панель аккаунта (Discord + Email)
├── styles.css              # Тёмная фиолетово-сливовая тема, адаптив desktop/mobile
├── favicon.svg             # Оригинальная эмблема Paldoxsuv
├── config.js               # Публичная конфигурация Supabase (URL, publishable key, emailEnabled)
├── assets/
│   └── hero-wasteland.jpg  # Оригинальный атмосферный арт
├── supabase/
│   └── migrations/
│       └── 001_player_profiles.sql  # SQL-миграция таблицы player_profiles + строгий RLS
├── vendor/
│   └── supabase-2.121.0.umd.js  # Зафиксированный self-hosted SDK @supabase/supabase-js@2.121.0
├── js/
│   ├── auth-core.js        # Валидация конфига/email, Discord & Email auth, cooldown-таймер
│   ├── profile-core.js     # Валидация и CRUD кабинета выжившего (player_profiles)
│   ├── cabinet-ui.js       # Безопасный DOM-рендер личного кабинета
│   ├── supabase-loader.js  # Загрузка локального pinned SDK
│   ├── atmosphere.js       # Лёгкий canvas-слой тлеющих искр (учитывает reduced-motion)
│   └── main.js             # Инициализация UI и обработчики входа/выхода
├── tests/
│   ├── auth-core.test.mjs      # 12 автотестов auth (node --test)
│   ├── profile-core.test.mjs   # Автотесты кабинета, изоляции user_id и аудит SQL RLS
│   └── cabinet-fixture.html    # Изолированный локальный стенд для визуального QA кабинета
└── package.json
```

---

## 1. Настройка отдельного Discord OAuth2 App

> Используйте **отдельное** приложение в Discord Developer Portal специально для Paldoxsuv — не смешивайте его с другими проектами.

1. Откройте [Discord Developer Portal](https://discord.com/developers/applications) и нажмите **New Application** (например, `Paldoxsuv`).
2. В разделе **OAuth2**:
   - Скопируйте **Client ID**.
   - Нажмите **Reset Secret** и сохраните **Client Secret** (он нужен только для Supabase Dashboard, **не** добавляйте его в код сайта).
   - В блоке **Redirects** добавьте callback URL вашего проекта Supabase:
     ```text
     https://<YOUR-PROJECT-REF>.supabase.co/auth/v1/callback
     ```
3. Сохраните изменения (**Save Changes**).

---

## 2. Настройка Supabase Auth

1. Откройте ваш проект в [Supabase Dashboard](https://supabase.com/dashboard).
2. Перейдите в **Authentication → Sign In / Providers → Discord**:
   - Включите провайдер **Discord**.
   - Вставьте **Client ID** и **Client Secret** из Discord Developer Portal.
   - Сохраните изменения.
3. Перейдите в **Authentication → URL Configuration**:
   - **Site URL**: укажите ваш продакшн URL на GitHub Pages, например:
     ```text
     https://<your-github-username>.github.io/<repo-name>/
     ```
   - **Redirect URLs**: добавьте разрешённые адреса возврата (точный URL с завершающим `/` и локальный адрес для проверки):
     ```text
     https://<your-github-username>.github.io/<repo-name>/
     http://127.0.0.1:4173/
     ```
4. Перейдите в **Project Settings → Data API** и **Project Settings → API Keys**:
   - Скопируйте **Project URL** (`https://<project-ref>.supabase.co`).
   - Скопируйте **Publishable key** (`sb_publishable_...`, либо legacy `anon` key).

---

## 3. Настройка Email Magic Link (Gmail SMTP) и `config.js`

1. В Supabase Dashboard откройте **Project Settings → Authentication → SMTP Settings** и подключите ваш SMTP (например, Gmail SMTP с App Password).
2. В **Authentication → Email Templates → Magic Link** убедитесь, что используется `{{ .ConfirmationURL }}` (ссылка для входа).
3. В **Authentication → URL Configuration → Redirect URLs** убедитесь, что добавлен точный URL вашего сайта (он передаётся в `emailRedirectTo`).
4. Откройте `config.js` и подставьте **только публичные** параметры:

```js
window.PALDOXSUV_CONFIG = {
  supabaseUrl: "https://<your-project-ref>.supabase.co",
  supabasePublishableKey: "sb_publishable_<your-public-key>",
  redirectTo: "", // можно оставить пустым или указать точный URL GitHub Pages
  emailEnabled: false, // переключите на true после настройки и проверки SMTP
  profilesEnabled: false // переключите на true после применения supabase/migrations/001_player_profiles.sql
};
```

### Применение SQL-миграции личного кабинета (`player_profiles`)
1. Проверьте файл `supabase/migrations/001_player_profiles.sql`.
2. Примените его в вашем новом проекте Supabase (через SQL Editor или Supabase CLI).
3. Таблица `public.player_profiles` создаётся с `ENABLE/FORCE ROW LEVEL SECURITY`, отзывом прав у `PUBLIC` и `anon`, правами `SELECT, INSERT, UPDATE` только для `authenticated`, политиками `auth.uid() = user_id` и без `SECURITY DEFINER`.
4. После применения миграции переключите `profilesEnabled: true` в `config.js`.

### Безопасность
- **Никогда** не вставляйте в `config.js` приватные ключи (`sb_secret_*`, `service_role`), SMTP-пароли или Discord Client Secret.
- Пока в `config.js` стоят placeholder-значения, сайт автоматически переходит в состояние **«Auth не настроен»** и **не симулирует** вход или отправку писем.
- Пока `emailEnabled: false`, форма входа по email заблокирована и не вызывает `signInWithOtp`.
- После успешной отправки magic-link включается 60-секундный таймер от повторной отправки.
- При обнаружении `sb_secret_` или `service_role` JWT клиент блокирует инициализацию с предупреждением.

---

## 4. Деплой на GitHub Pages

1. Создайте новый репозиторий (например, `paldoxsuv-site`) и загрузите содержимое этой папки в корень ветки `main`.
2. В настройках репозитория откройте **Settings → Pages**:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` / `/ (root)`
3. Файл `.nojekyll` уже лежит в корне — GitHub Pages отдаст статические файлы напрямую.
4. Убедитесь, что итоговый URL (`https://<user>.github.io/<repo>/`) совпадает с **Site URL** и **Redirect URLs** в Supabase Dashboard.

---

## 5. Локальный запуск и тесты

Запуск автотестов (Node.js 18+):

```bash
npm test
```

Запуск изолированного локального сервера:

```bash
npm run serve
```

После запуска откройте `http://127.0.0.1:4173/`.
