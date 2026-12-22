/**
 * Paldoxsuv Auth Core
 * Чистая логика валидации конфигурации, безопасного разбора профиля (Discord / Email)
 * и управления состояниями Supabase Auth (Discord OAuth PKCE + Email Magic Link OTP).
 * Не зависит от DOM и может тестироваться напрямую в Node.js.
 */

export const EMAIL_COOLDOWN_SECONDS = 60;

const ALLOWED_AVATAR_HOSTS = new Set([
  "cdn.discordapp.com",
  "media.discordapp.net"
]);

const PLACEHOLDER_PATTERNS = [
  /YOUR[-_]?PROJECT[-_]?REF/i,
  /YOUR[-_]?PUBLISHABLE[-_]?KEY/i,
  /YOUR[-_]?ANON[-_]?KEY/i,
  /REPLACE[-_]?ME/i,
  /PLACEHOLDER/i,
  /^<.+>$/
];

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Проверяет, содержит ли строка placeholder-значение.
 * @param {string} value
 * @returns {boolean}
 */
export function isPlaceholderValue(value) {
  if (typeof value !== "string") return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(trimmed));
}

/**
 * Проверяет, не является ли ключ приватным секретом Supabase.
 * @param {string} key
 * @returns {boolean}
 */
export function isLikelySecretKey(key) {
  if (typeof key !== "string") return false;
  const trimmed = key.trim();
  if (/^sb_secret_/i.test(trimmed)) return true;

  const parts = trimmed.split(".");
  if (parts.length === 3) {
    try {
      const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
      const decoded =
        typeof atob === "function"
          ? atob(padded)
          : Buffer.from(padded, "base64").toString("utf8");
      const payload = JSON.parse(decoded);
      if (payload && payload.role === "service_role") {
        return true;
      }
    } catch {
      // Некорректный JWT игнорируется
    }
  }
  return false;
}

/**
 * Валидирует email-адрес перед отправкой magic-link.
 * @param {unknown} rawEmail
 * @returns {{ ok: boolean, email: string, message: string }}
 */
export function validateEmail(rawEmail) {
  if (typeof rawEmail !== "string") {
    return { ok: false, email: "", message: "Введите адрес электронной почты." };
  }
  const normalized = rawEmail.trim().toLowerCase();
  if (!normalized) {
    return { ok: false, email: "", message: "Введите адрес электронной почты." };
  }
  if (normalized.length > 254 || !SIMPLE_EMAIL_REGEX.test(normalized)) {
    return {
      ok: false,
      email: normalized,
      message: "Введите корректный адрес электронной почты."
    };
  }
  return { ok: true, email: normalized, message: "" };
}

/**
 * Валидирует публичную конфигурацию Supabase из config.js.
 * @param {object | null | undefined} config
 * @returns {{ ok: boolean, reason: string, message: string, url?: string, key?: string, redirectTo?: string, emailEnabled?: boolean }}
 */
export function validateSupabaseConfig(config) {
  if (!config || typeof config !== "object") {
    return {
      ok: false,
      reason: "missing_config",
      message: "Файл config.js не загружен или не содержит window.PALDOXSUV_CONFIG."
    };
  }

  const rawUrl = typeof config.supabaseUrl === "string" ? config.supabaseUrl.trim() : "";
  const rawKey =
    typeof config.supabasePublishableKey === "string"
      ? config.supabasePublishableKey.trim()
      : "";

  if (isPlaceholderValue(rawUrl) || isPlaceholderValue(rawKey)) {
    return {
      ok: false,
      reason: "placeholder",
      message:
        "Supabase Auth ещё не настроен: укажите публичный URL проекта и publishable key в config.js."
    };
  }

  if (isLikelySecretKey(rawKey)) {
    return {
      ok: false,
      reason: "secret_key_detected",
      message:
        "Обнаружен приватный ключ (sb_secret_ / service_role). Удалите его из config.js и используйте только публичный publishable/anon ключ."
    };
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return {
      ok: false,
      reason: "invalid_url",
      message: "Некорректный формат supabaseUrl в config.js."
    };
  }

  const isLocalDev =
    parsedUrl.protocol === "http:" &&
    (parsedUrl.hostname === "localhost" || parsedUrl.hostname === "127.0.0.1");

  if (parsedUrl.protocol !== "https:" && !isLocalDev) {
    return {
      ok: false,
      reason: "insecure_url",
      message: "supabaseUrl должен использовать протокол HTTPS."
    };
  }

  const redirectTo =
    typeof config.redirectTo === "string" ? config.redirectTo.trim() : "";
  if (redirectTo) {
    try {
      const parsedRedirect = new URL(redirectTo);
      if (parsedRedirect.protocol !== "https:" && parsedRedirect.protocol !== "http:") {
        return {
          ok: false,
          reason: "invalid_redirect",
          message: "Некорректный протокол в redirectTo."
        };
      }
    } catch {
      return {
        ok: false,
        reason: "invalid_redirect",
        message: "Некорректный формат redirectTo в config.js."
      };
    }
  }

  return {
    ok: true,
    reason: "ready",
    message: "Конфигурация Supabase готова.",
    url: parsedUrl.origin + parsedUrl.pathname.replace(/\/+$/, ""),
    key: rawKey,
    redirectTo,
    emailEnabled: config.emailEnabled === true
  };
}

/**
 * Вычисляет точный redirectTo / emailRedirectTo URL для GitHub Pages (включая подпуть /<repo>/) и localhost.
 * @param {string | undefined} configuredRedirect
 * @param {{ origin?: string, pathname?: string } | undefined} locationLike
 * @returns {string}
 */
export function resolveRedirectUrl(configuredRedirect, locationLike) {
  if (typeof configuredRedirect === "string" && configuredRedirect.trim()) {
    return configuredRedirect.trim();
  }
  if (!locationLike || !locationLike.origin) {
    return "";
  }
  const pathname = locationLike.pathname || "/";
  const cleanPath = pathname.endsWith("/index.html")
    ? pathname.slice(0, -"index.html".length)
    : pathname;
  return `${locationLike.origin}${cleanPath}`;
}

/**
 * Разрешает только безопасные HTTPS URL аватаров с официальных CDN Discord.
 * @param {unknown} rawUrl
 * @returns {string | null}
 */
export function sanitizeDiscordAvatarUrl(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (!ALLOWED_AVATAR_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Очищает текстовое поле профиля от управляющих символов и ограничивает длину.
 * @param {unknown} value
 * @param {number} maxLength
 * @returns {string}
 */
export function sanitizeDisplayText(value, maxLength = 48) {
  if (typeof value !== "string") return "";
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.slice(0, maxLength);
}

/**
 * Извлекает безопасный публичный профиль пользователя из Supabase session.user
 * (поддерживает Discord OAuth и Email Magic Link).
 * @param {object | null | undefined} user
 * @returns {{ displayName: string, handle: string, avatarUrl: string | null, initials: string, providerId: string, providerLabel: string }}
 */
export function extractUserProfile(user) {
  const meta = (user && typeof user.user_metadata === "object" && user.user_metadata) || {};
  const appMeta = (user && typeof user.app_metadata === "object" && user.app_metadata) || {};
  const customClaims =
    meta.custom_claims && typeof meta.custom_claims === "object" ? meta.custom_claims : {};

  const provider = typeof appMeta.provider === "string" ? appMeta.provider.toLowerCase() : "";
  const hasDiscordMeta = Boolean(
    customClaims.global_name || meta.preferred_username || meta.provider_id || meta.avatar_url
  );
  const isEmailOnly = provider === "email" || (!hasDiscordMeta && typeof user?.email === "string");

  if (isEmailOnly) {
    const safeEmail = sanitizeDisplayText(user?.email || "", 64);
    const localPart = safeEmail.includes("@") ? safeEmail.split("@")[0] : safeEmail;
    const displayName = sanitizeDisplayText(meta.full_name || meta.name || safeEmail, 48) || "Выживший";
    const initialsSource = (localPart || displayName).replace(/[^A-Za-zА-Яа-яЁё0-9]/g, "");
    const initials = (initialsSource.slice(0, 2) || "PX").toUpperCase();

    return {
      displayName,
      handle: "",
      avatarUrl: null,
      initials,
      providerId: "Email Magic Link",
      providerLabel: "Аккаунт Email"
    };
  }

  const displayName =
    sanitizeDisplayText(customClaims.global_name, 48) ||
    sanitizeDisplayText(meta.full_name, 48) ||
    sanitizeDisplayText(meta.name, 48) ||
    sanitizeDisplayText(meta.preferred_username, 48) ||
    "Выживший";

  const rawHandle =
    sanitizeDisplayText(meta.preferred_username, 36) ||
    sanitizeDisplayText(meta.name, 36) ||
    "";
  const handle = rawHandle && rawHandle !== displayName ? `@${rawHandle.replace(/^@+/, "")}` : "";

  const avatarUrl = sanitizeDiscordAvatarUrl(meta.avatar_url || meta.picture);

  const initialsSource = displayName.replace(/[^A-Za-zА-Яа-яЁё0-9]/g, "");
  const initials = (initialsSource.slice(0, 2) || "PX").toUpperCase();

  const rawProviderId = sanitizeDisplayText(meta.provider_id || meta.sub || "", 24);
  const providerId = rawProviderId ? `ID ···${rawProviderId.slice(-4)}` : "Discord OAuth";

  return {
    displayName,
    handle,
    avatarUrl,
    initials,
    providerId,
    providerLabel: "Профиль Discord"
  };
}

/** Обратная совместимость со старым именем функции. */
export const extractDiscordProfile = extractUserProfile;

/**
 * Читает OAuth / Magic-Link ошибку из URL.
 * @param {string} search
 * @param {string} hash
 * @returns {string | null}
 */
export function parseOAuthErrorFromUrl(search = "", hash = "") {
  const queryParams = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const hashString = hash.startsWith("#") ? hash.slice(1) : hash;
  const hashParams = new URLSearchParams(hashString);

  const errorCode = queryParams.get("error") || hashParams.get("error");
  const errorDesc =
    queryParams.get("error_description") || hashParams.get("error_description");

  if (!errorCode && !errorDesc) return null;

  if (errorCode === "access_denied") {
    return "Вход был отменён или ссылка истекла.";
  }

  return sanitizeDisplayText(errorDesc || errorCode, 160) || "Не удалось завершить вход.";
}

/**
 * Контроллер авторизации: Discord OAuth (PKCE) + Email Magic Link (OTP с feature flag и cooldown).
 * @param {{
 *   config: object,
 *   createClient?: (url: string, key: string, options: object) => object,
 *   locationLike?: { origin?: string, pathname?: string, search?: string, hash?: string },
 *   onStateChange: (state: object) => void,
 *   onCleanUrl?: () => void,
 *   cooldownSeconds?: number,
 *   setIntervalFn?: typeof setInterval,
 *   clearIntervalFn?: typeof clearInterval
 * }} deps
 */
export function createAuthController(deps) {
  const {
    config,
    createClient,
    locationLike,
    onStateChange,
    onCleanUrl,
    cooldownSeconds = EMAIL_COOLDOWN_SECONDS,
    setIntervalFn = globalThis.setInterval?.bind(globalThis),
    clearIntervalFn = globalThis.clearInterval?.bind(globalThis)
  } = deps;

  let client = null;
  let subscription = null;
  let cooldownTimer = null;

  const emailFeatureFlag = config?.emailEnabled === true;

  let currentState = {
    status: "loading",
    userId: null,
    profile: null,
    message: "",
    error: null,
    configReason: null,
    emailEnabled: emailFeatureFlag,
    emailStatus: emailFeatureFlag ? "idle" : "disabled",
    emailMessage: emailFeatureFlag ? "" : "Вход по email отключён до настройки SMTP.",
    emailError: null,
    emailCooldownRemaining: 0
  };

  function emit(patch) {
    currentState = { ...currentState, ...patch };
    onStateChange({ ...currentState });
  }

  function stopCooldown() {
    if (cooldownTimer !== null && typeof clearIntervalFn === "function") {
      clearIntervalFn(cooldownTimer);
      cooldownTimer = null;
    }
  }

  function startCooldown() {
    stopCooldown();
    if (!Number.isFinite(cooldownSeconds) || cooldownSeconds <= 0) {
      emit({ emailCooldownRemaining: 0 });
      return;
    }

    emit({ emailCooldownRemaining: cooldownSeconds });

    if (typeof setIntervalFn !== "function") return;

    cooldownTimer = setIntervalFn(() => {
      const next = Math.max(0, currentState.emailCooldownRemaining - 1);
      if (next <= 0) {
        stopCooldown();
      }
      emit({ emailCooldownRemaining: next });
    }, 1000);
  }

  async function init() {
    emit({ status: "loading", error: null, message: "Проверка сессии…" });

    const validation = validateSupabaseConfig(config);
    if (!validation.ok) {
      emit({
        status: "unconfigured",
        profile: null,
        message: validation.message,
        error: validation.reason === "secret_key_detected" ? validation.message : null,
        configReason: validation.reason,
        emailStatus: "disabled",
        emailMessage: emailFeatureFlag
          ? "Вход по email станет доступен после настройки Supabase в config.js."
          : "Вход по email отключён до настройки SMTP.",
        emailError: null
      });
      return currentState;
    }

    if (typeof createClient !== "function") {
      emit({
        status: "error",
        profile: null,
        message: "",
        error: "Не удалось загрузить локальный клиент Supabase Auth.",
        configReason: "sdk_unavailable",
        emailStatus: "disabled"
      });
      return currentState;
    }

    const urlError = parseOAuthErrorFromUrl(locationLike?.search, locationLike?.hash);
    if (urlError && typeof onCleanUrl === "function") {
      onCleanUrl();
    }

    try {
      client = createClient(validation.url, validation.key, {
        auth: {
          flowType: "pkce",
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });

      const { data, error } = await client.auth.getSession();
      if (error) {
        emit({
          status: "error",
          profile: null,
          message: "",
          error: sanitizeDisplayText(error.message, 160) || "Ошибка проверки сессии Supabase."
        });
      } else if (data && data.session && data.session.user) {
        emit({
          status: "signed-in",
          userId: typeof data.session.user.id === "string" ? data.session.user.id : null,
          profile: extractUserProfile(data.session.user),
          message: "Сессия активна",
          error: null
        });
      } else {
        emit({
          status: urlError ? "error" : "signed-out",
          userId: null,
          profile: null,
          message: "",
          error: urlError,
          emailStatus: emailFeatureFlag ? "idle" : "disabled",
          emailMessage: emailFeatureFlag ? "" : "Вход по email отключён до настройки SMTP."
        });
      }

      const listener = client.auth.onAuthStateChange((event, session) => {
        if (session && session.user) {
          if (event === "SIGNED_IN" && typeof onCleanUrl === "function") {
            onCleanUrl();
          }
          stopCooldown();
          emit({
            status: "signed-in",
            userId: typeof session.user.id === "string" ? session.user.id : null,
            profile: extractUserProfile(session.user),
            message: "Сессия активна",
            error: null,
            emailCooldownRemaining: 0
          });
        } else if (event === "SIGNED_OUT") {
          emit({
            status: "signed-out",
            userId: null,
            profile: null,
            message: "",
            error: null,
            emailStatus: emailFeatureFlag ? "idle" : "disabled",
            emailMessage: emailFeatureFlag ? "" : "Вход по email отключён до настройки SMTP.",
            emailError: null
          });
        }
      });

      subscription = listener?.data?.subscription || null;
    } catch (err) {
      emit({
        status: "error",
        profile: null,
        message: "",
        error:
          sanitizeDisplayText(err?.message, 160) ||
          "Не удалось инициализировать Supabase Auth."
      });
    }

    return currentState;
  }

  async function signInWithDiscord() {
    if (currentState.status === "unconfigured" || !client) {
      emit({
        status: "unconfigured",
        profile: null,
        message:
          currentState.message ||
          "Supabase Auth не настроен. Укажите публичный URL и publishable key в config.js.",
        error: null
      });
      return { ok: false, reason: "unconfigured" };
    }

    emit({ status: "loading", error: null, message: "Переход к Discord OAuth…" });

    try {
      const redirectTo = resolveRedirectUrl(config?.redirectTo, locationLike);
      const { error } = await client.auth.signInWithOAuth({
        provider: "discord",
        options: redirectTo ? { redirectTo } : {}
      });

      if (error) {
        emit({
          status: "error",
          error: sanitizeDisplayText(error.message, 160) || "Ошибка запуска входа через Discord.",
          message: ""
        });
        return { ok: false, reason: "oauth_error", error };
      }

      return { ok: true };
    } catch (err) {
      emit({
        status: "error",
        error: sanitizeDisplayText(err?.message, 160) || "Сбой при запросе к Supabase Auth.",
        message: ""
      });
      return { ok: false, reason: "exception", error: err };
    }
  }

  async function signInWithEmail(rawEmail) {
    if (currentState.status === "unconfigured" || !client) {
      emit({
        emailStatus: "disabled",
        emailError: null,
        emailMessage: "Supabase Auth не настроен в config.js."
      });
      return { ok: false, reason: "unconfigured" };
    }

    if (!emailFeatureFlag) {
      emit({
        emailStatus: "disabled",
        emailError: null,
        emailMessage: "Вход по email отключён до настройки SMTP."
      });
      return { ok: false, reason: "email_disabled" };
    }

    if (currentState.emailCooldownRemaining > 0) {
      return {
        ok: false,
        reason: "cooldown",
        remaining: currentState.emailCooldownRemaining
      };
    }

    const emailCheck = validateEmail(rawEmail);
    if (!emailCheck.ok) {
      emit({
        emailStatus: "error",
        emailError: emailCheck.message,
        emailMessage: ""
      });
      return { ok: false, reason: "invalid_email" };
    }

    emit({
      emailStatus: "sending",
      emailError: null,
      emailMessage: "Отправляем ссылку для входа…"
    });

    try {
      const emailRedirectTo = resolveRedirectUrl(config?.redirectTo, locationLike);
      const { error } = await client.auth.signInWithOtp({
        email: emailCheck.email,
        options: emailRedirectTo ? { emailRedirectTo } : {}
      });

      if (error) {
        emit({
          emailStatus: "error",
          emailError:
            sanitizeDisplayText(error.message, 160) ||
            "Не удалось отправить ссылку на почту.",
          emailMessage: ""
        });
        return { ok: false, reason: "otp_error", error };
      }

      emit({
        emailStatus: "sent",
        emailError: null,
        emailMessage: `Ссылка отправлена на ${emailCheck.email}. Проверьте почту и «Спам».`
      });
      startCooldown();
      return { ok: true, email: emailCheck.email };
    } catch (err) {
      emit({
        emailStatus: "error",
        emailError:
          sanitizeDisplayText(err?.message, 160) ||
          "Сбой при отправке magic-link через Supabase.",
        emailMessage: ""
      });
      return { ok: false, reason: "exception", error: err };
    }
  }

  async function signOut() {
    if (!client) {
      return { ok: false, reason: "unconfigured" };
    }

    emit({ status: "loading", error: null, message: "Выход из аккаунта…" });

    try {
      const { error } = await client.auth.signOut();
      if (error) {
        emit({
          status: "error",
          error: sanitizeDisplayText(error.message, 160) || "Не удалось завершить сессию.",
          message: ""
        });
        return { ok: false, reason: "signout_error", error };
      }

      emit({
        status: "signed-out",
        userId: null,
        profile: null,
        message: "",
        error: null
      });
      return { ok: true };
    } catch (err) {
      emit({
        status: "error",
        error: sanitizeDisplayText(err?.message, 160) || "Ошибка при выходе из аккаунта.",
        message: ""
      });
      return { ok: false, reason: "exception", error: err };
    }
  }

  function destroy() {
    stopCooldown();
    if (subscription && typeof subscription.unsubscribe === "function") {
      subscription.unsubscribe();
      subscription = null;
    }
  }

  return {
    init,
    signInWithDiscord,
    signInWithEmail,
    signOut,
    destroy,
    getClient: () => client,
    getState: () => ({ ...currentState })
  };
}
