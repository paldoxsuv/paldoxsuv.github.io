/**
 * Загружает локально зафиксированный (self-hosted) официальный SDK
 * @supabase/supabase-js@2.121.0 без зависимости от внешнего CDN в рантайме.
 */

export const SUPABASE_SDK_VERSION = "2.121.0";
const PINNED_SDK_PATH = "./vendor/supabase-2.121.0.umd.js";

let loadPromise = null;

export async function loadSupabaseCreateClient() {
  if (window.supabase && typeof window.supabase.createClient === "function") {
    return window.supabase.createClient;
  }

  if (!loadPromise) {
    loadPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = PINNED_SDK_PATH;
      script.async = true;
      script.onload = () => {
        if (window.supabase && typeof window.supabase.createClient === "function") {
          resolve(window.supabase.createClient);
        } else {
          reject(new Error("Загруженный SDK Supabase не экспортировал createClient."));
        }
      };
      script.onerror = () => {
        loadPromise = null;
        reject(new Error(`Не удалось загрузить локальный SDK ${PINNED_SDK_PATH}.`));
      };
      document.head.appendChild(script);
    });
  }

  return loadPromise;
}
