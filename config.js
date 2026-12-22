/**
 * Paldoxsuv — публичная конфигурация Supabase Auth.
 *
 * БЕЗОПАСНОСТЬ:
 * - Здесь хранятся ТОЛЬКО публичные параметры клиента (Project URL и Publishable/Anon key).
 * - НИКОГДА не вставляйте сюда service_role / sb_secret_* ключ, SMTP-пароли или Discord Client Secret.
 * - Пока значения остаются placeholder-заглушками, сайт работает в режиме «не настроено»
 *   и не симулирует авторизацию или отправку писем.
 */
window.PALDOXSUV_CONFIG = {
  // URL проекта Supabase из Dashboard -> Project Settings -> Data API
  supabaseUrl: "https://efmnqtozclbwphprxwdj.supabase.co",

  // Публичный ключ из Dashboard -> Project Settings -> API Keys (Publishable key или legacy anon key)
  supabasePublishableKey: "sb_publishable_JQ7uOXMGGfPG6ofBJ0u3_Q__u8g9_hY",

  // Необязательно: точный URL возврата после OAuth и Email Magic Link
  // (например, "https://<user>.github.io/<repo>/").
  // Если оставить пустым, используется текущий URL страницы без query/hash.
  redirectTo: "",

  // Feature flag для входа по email (Magic Link через Supabase signInWithOtp).
  // Оставьте false, пока в Supabase не настроен SMTP (например, Gmail SMTP).
  emailEnabled: true,

  // Feature flag для личного кабинета выжившего (таблица public.player_profiles).
  // Оставьте false, пока в Supabase не применена миграция supabase/migrations/001_player_profiles.sql.
  profilesEnabled: true
};
