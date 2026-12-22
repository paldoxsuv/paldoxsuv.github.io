# Paldoxsuv — Promo Site & Discord Auth (Supabase)

Статический сайт survival-проекта **Paldoxsuv**, готовый к публикации в корне **GitHub Pages**, с авторизацией через **Supabase Auth (Discord OAuth2, PKCE)**.

## Структура проекта

```text
paldoxsuv-site/
├── .nojekyll               # Отключает Jekyll на GitHub Pages
├── index.html              # Промо-страница и панель аккаунта
├── styles.css              # Тёмная фиолетово-сливовая тема, адаптив desktop/mobile
├── favicon.svg             # Оригинальная эмблема Paldoxsuv
├── config.js               # Публичная конфигурация Supabase (URL + publishable key)
├── assets/
│   └── hero-wasteland.jpg  # Оригинальный атмосферный арт
├── js/
│   ├── auth-core.js        # Валидация конфига, безопасный профиль Discord, state machine
│   ├── supabase-loader.js  # Загрузка @supabase/supabase-js@2 с jsDelivr CDN
│   ├── atmosphere.js       # Лёгкий canvas-слой тлеющих искр (учитывает reduced-motion)
│   └── main.js             # Инициализация UI и обработчики входа/выхода
├── tests/
│   └── auth-core.test.mjs  # Автотесты (node --test)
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

## 3. Заполнение `config.js`

Откройте `config.js` и подставьте **только публичные** параметры:

```js
window.PALDOXSUV_CONFIG = {
  supabaseUrl: "https://<your-project-ref>.supabase.co",
  supabasePublishableKey: "sb_publishable_<your-public-key>",
  redirectTo: "" // можно оставить пустым или указать точный URL GitHub Pages
};
```

### Безопасность
- **Никогда** не вставляйте в `config.js` приватные ключи (`sb_secret_*`, `service_role`) или Discord Client Secret.
- Пока в `config.js` стоят placeholder-значения, сайт автоматически переходит в состояние **«Auth не настроен»** и **не симулирует** вход.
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
