/**
 * Загружает официальный браузерный SDK @supabase/supabase-js v2.
 * Используется только когда конфигурация в config.js валидна (не placeholder),
 * чтобы страница не падала в офлайне и не тратила лишние запросы до настройки.
 */

const SUPABASE_ESM_CDN = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

let cachedCreateClient = null;

export async function loadSupabaseCreateClient() {
  if (cachedCreateClient) {
    return cachedCreateClient;
  }

  if (window.supabase && typeof window.supabase.createClient === "function") {
    cachedCreateClient = window.supabase.createClient;
    return cachedCreateClient;
  }

  const mod = await import(SUPABASE_ESM_CDN);
  if (mod && typeof mod.createClient === "function") {
    cachedCreateClient = mod.createClient;
    return cachedCreateClient;
  }

  throw new Error("Не удалось получить createClient из @supabase/supabase-js");
}
