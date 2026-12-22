/**
 * Paldoxsuv — публичная конфигурация Supabase Auth.
 *
 * БЕЗОПАСНОСТЬ:
 * - Здесь хранятся ТОЛЬКО публичные параметры клиента (Project URL и Publishable/Anon key).
 * - НИКОГДА не вставляйте сюда service_role / sb_secret_* ключ или Discord Client Secret.
 * - Пока значения остаются placeholder-заглушками, сайт работает в режиме «не настроено»
 *   и не симулирует авторизацию.
 */
window.PALDOXSUV_CONFIG = {
  // URL проекта Supabase из Dashboard -> Project Settings -> Data API
  supabaseUrl: "https://efmnqtozclbwphprxwdj.supabase.co",

  // Публичный ключ из Dashboard -> Project Settings -> API Keys (Publishable key или legacy anon key)
  supabasePublishableKey: "sb_publishable_JQ7uOXMGGfPG6ofBJ0u3_Q__u8g9_hY",

  // Необязательно: явный URL возврата после OAuth (например, "https://<user>.github.io/<repo>/").
  // Если оставить пустым, используется текущий URL страницы без query/hash.
  redirectTo: ""
};
