/**
 * Paldoxsuv Survivor Cabinet Core (player_profiles)
 * Чистая логика валидации полей кабинета, работы с таблицей public.player_profiles
 * строго от имени текущего auth.uid(), без ложных сохранений и без гостевых запросов.
 */

export const PROFILE_TABLE = "player_profiles";

export const PROFILE_COLUMNS = [
  "user_id",
  "callsign",
  "roblox_username",
  "preferred_language",
  "playstyle",
  "region",
  "prep_callsign_set",
  "prep_roblox_added",
  "prep_style_chosen",
  "prep_privacy_reviewed",
  "updated_at"
].join(",");

export const ALLOWED_LANGUAGES = Object.freeze(["ru", "en"]);
export const ALLOWED_PLAYSTYLES = Object.freeze(["solo", "team", "explore", "build"]);
export const ALLOWED_REGIONS = Object.freeze(["europe", "na", "asia", "other"]);

const CALLSIGN_REGEX = /^[A-Za-zА-Яа-яЁё0-9 _.-]+$/;
const ROBLOX_USERNAME_REGEX = /^[A-Za-z0-9_]+$/;

/**
 * Возвращает пустой профиль со значениями по умолчанию.
 * @returns {object}
 */
export function createDefaultSurvivorProfile() {
  return {
    callsign: "",
    roblox_username: "",
    preferred_language: "ru",
    playstyle: "solo",
    region: "europe",
    prep_callsign_set: false,
    prep_roblox_added: false,
    prep_style_chosen: false,
    prep_privacy_reviewed: false,
    updated_at: null
  };
}

/**
 * Нормализует запись из БД или формы в безопасный объект профиля.
 * Никогда не переносит чужой user_id.
 * @param {object | null | undefined} raw
 * @returns {object}
 */
export function normalizeSurvivorProfile(raw) {
  const defaults = createDefaultSurvivorProfile();
  if (!raw || typeof raw !== "object") {
    return defaults;
  }

  const callsign =
    typeof raw.callsign === "string"
      ? raw.callsign.replace(/[\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim()
      : "";

  const robloxUsername =
    typeof raw.roblox_username === "string"
      ? raw.roblox_username.replace(/[\u0000-\u001F\u007F]/g, "").trim()
      : "";

  const preferredLanguage = ALLOWED_LANGUAGES.includes(raw.preferred_language)
    ? raw.preferred_language
    : defaults.preferred_language;

  const playstyle = ALLOWED_PLAYSTYLES.includes(raw.playstyle)
    ? raw.playstyle
    : defaults.playstyle;

  const region = ALLOWED_REGIONS.includes(raw.region)
    ? raw.region
    : defaults.region;

  return {
    callsign,
    roblox_username: robloxUsername,
    preferred_language: preferredLanguage,
    playstyle,
    region,
    prep_callsign_set: Boolean(raw.prep_callsign_set),
    prep_roblox_added: Boolean(raw.prep_roblox_added),
    prep_style_chosen: Boolean(raw.prep_style_chosen),
    prep_privacy_reviewed: Boolean(raw.prep_privacy_reviewed),
    updated_at: typeof raw.updated_at === "string" ? raw.updated_at : null
  };
}

/**
 * Валидирует черновик профиля перед отправкой в Supabase.
 * Ограничения синхронизированы с CHECK constraints в 001_player_profiles.sql.
 * @param {object | null | undefined} raw
 * @returns {{ ok: boolean, data: object, errors: Record<string, string>, message: string }}
 */
export function validateSurvivorProfile(raw) {
  const errors = {};
  const source = raw && typeof raw === "object" ? raw : {};

  const callsign =
    typeof source.callsign === "string"
      ? source.callsign.replace(/[\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim()
      : "";

  if (callsign.length > 0) {
    if (callsign.length < 2 || callsign.length > 24) {
      errors.callsign = "Позывной должен быть от 2 до 24 символов (или оставьте пустым).";
    } else if (!CALLSIGN_REGEX.test(callsign)) {
      errors.callsign = "Позывной может содержать только буквы, цифры, пробел, _, - и точку.";
    }
  }

  const robloxUsername =
    typeof source.roblox_username === "string"
      ? source.roblox_username.replace(/[\u0000-\u001F\u007F]/g, "").trim()
      : "";

  if (robloxUsername.length > 0) {
    if (robloxUsername.length < 3 || robloxUsername.length > 20) {
      errors.roblox_username = "Roblox username должен быть от 3 до 20 символов (или оставьте пустым).";
    } else if (!ROBLOX_USERNAME_REGEX.test(robloxUsername)) {
      errors.roblox_username = "Roblox username может содержать только латинские буквы, цифры и _.";
    }
  }

  const preferredLanguage = source.preferred_language;
  if (!ALLOWED_LANGUAGES.includes(preferredLanguage)) {
    errors.preferred_language = "Выберите язык предпочтений: RU или EN.";
  }

  const playstyle = source.playstyle;
  if (!ALLOWED_PLAYSTYLES.includes(playstyle)) {
    errors.playstyle = "Выберите корректный стиль игры.";
  }

  const region = source.region;
  if (!ALLOWED_REGIONS.includes(region)) {
    errors.region = "Выберите корректный регион.";
  }

  const data = {
    callsign,
    roblox_username: robloxUsername,
    preferred_language: ALLOWED_LANGUAGES.includes(preferredLanguage) ? preferredLanguage : "ru",
    playstyle: ALLOWED_PLAYSTYLES.includes(playstyle) ? playstyle : "solo",
    region: ALLOWED_REGIONS.includes(region) ? region : "europe",
    prep_callsign_set: Boolean(source.prep_callsign_set),
    prep_roblox_added: Boolean(source.prep_roblox_added),
    prep_style_chosen: Boolean(source.prep_style_chosen),
    prep_privacy_reviewed: Boolean(source.prep_privacy_reviewed)
  };

  const errorMessages = Object.values(errors);
  return {
    ok: errorMessages.length === 0,
    data,
    errors,
    message: errorMessages[0] || ""
  };
}

/**
 * Сравнивает два объекта профиля (без updated_at), чтобы определить наличие несохранённых правок.
 * @param {object} a
 * @param {object} b
 * @returns {boolean}
 */
export function areProfilesEqual(a, b) {
  if (!a || !b) return false;
  const keys = [
    "callsign",
    "roblox_username",
    "preferred_language",
    "playstyle",
    "region",
    "prep_callsign_set",
    "prep_roblox_added",
    "prep_style_chosen",
    "prep_privacy_reviewed"
  ];
  return keys.every((key) => a[key] === b[key]);
}

function sanitizeErrorMessage(rawMessage, fallback) {
  if (typeof rawMessage !== "string") return fallback;
  const cleaned = rawMessage.replace(/[\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim();
  return cleaned.slice(0, 180) || fallback;
}

/**
 * Контроллер личного кабинета выжившего.
 * - Никогда не выполняет запросы без авторизованного userId.
 * - Никогда не выполняет запросы, если profilesEnabled !== true.
 * - Привязан строго к authUserId; игнорирует любые внешние user_id в черновике.
 * - Оптимистичность без ложных сохранений: статус "saved" ставится только после ответа сервера.
 *
 * @param {{
 *   profilesEnabled: boolean,
 *   getClient: () => object | null,
 *   onStateChange: (state: object) => void
 * }} deps
 */
export function createProfileController(deps) {
  const { profilesEnabled, getClient, onStateChange } = deps;

  let activeUserId = null;
  let hasExistingRecord = false;
  let loadSequence = 0;

  let currentState = {
    enabled: profilesEnabled === true,
    userId: null,
    status: profilesEnabled === true ? "idle" : "disabled",
    savedProfile: createDefaultSurvivorProfile(),
    draftProfile: createDefaultSurvivorProfile(),
    dirty: false,
    fieldErrors: {},
    message:
      profilesEnabled === true
        ? ""
        : "Кабинет выжившего ожидает применения SQL-миграции (profilesEnabled: false в config.js).",
    error: null
  };

  function emit(patch) {
    currentState = { ...currentState, ...patch };
    onStateChange({
      ...currentState,
      savedProfile: { ...currentState.savedProfile },
      draftProfile: { ...currentState.draftProfile },
      fieldErrors: { ...currentState.fieldErrors }
    });
  }

  async function loadForUser(userId) {
    if (typeof userId !== "string" || !userId.trim()) {
      clearForSignOut();
      return { ok: false, reason: "unauthenticated" };
    }

    activeUserId = userId.trim();

    if (profilesEnabled !== true) {
      emit({
        userId: activeUserId,
        status: "disabled",
        error: null,
        message:
          "Кабинет выжившего отключён до применения миграции 001_player_profiles.sql и включения profilesEnabled: true в config.js."
      });
      return { ok: false, reason: "profiles_disabled" };
    }

    const client = typeof getClient === "function" ? getClient() : null;
    if (!client || typeof client.from !== "function") {
      emit({
        userId: activeUserId,
        status: "error",
        error: "Клиент Supabase недоступен для загрузки кабинета.",
        message: ""
      });
      return { ok: false, reason: "no_client" };
    }

    const seq = ++loadSequence;
    emit({
      userId: activeUserId,
      status: "loading",
      error: null,
      fieldErrors: {},
      message: "Загружаем данные выжившего…"
    });

    try {
      const { data, error } = await client
        .from(PROFILE_TABLE)
        .select(PROFILE_COLUMNS)
        .eq("user_id", activeUserId)
        .maybeSingle();

      // Защита от гонки после выхода или смены пользователя
      if (seq !== loadSequence || activeUserId !== userId.trim()) {
        return { ok: false, reason: "stale" };
      }

      if (error) {
        emit({
          status: "error",
          error: sanitizeErrorMessage(error.message, "Не удалось загрузить профиль из Supabase."),
          message: ""
        });
        return { ok: false, reason: "load_error", error };
      }

      if (data) {
        if (data.user_id && data.user_id !== activeUserId) {
          emit({
            status: "error",
            error: "Нарушение изоляции профиля: получен чужой user_id.",
            message: ""
          });
          return { ok: false, reason: "user_mismatch" };
        }
        hasExistingRecord = true;
        const normalized = normalizeSurvivorProfile(data);
        emit({
          status: "ready",
          savedProfile: normalized,
          draftProfile: { ...normalized },
          dirty: false,
          fieldErrors: {},
          error: null,
          message: ""
        });
      } else {
        hasExistingRecord = false;
        const fresh = createDefaultSurvivorProfile();
        emit({
          status: "ready",
          savedProfile: fresh,
          draftProfile: { ...fresh },
          dirty: false,
          fieldErrors: {},
          error: null,
          message: "Профиль ещё не заполнен — сохраните настройки, чтобы создать запись."
        });
      }

      return { ok: true, exists: hasExistingRecord };
    } catch (err) {
      if (seq !== loadSequence) return { ok: false, reason: "stale" };
      emit({
        status: "error",
        error: sanitizeErrorMessage(err?.message, "Сбой при загрузке профиля выжившего."),
        message: ""
      });
      return { ok: false, reason: "exception", error: err };
    }
  }

  function updateDraft(patch) {
    if (!activeUserId || profilesEnabled !== true) return;
    // Явно отбрасываем любой user_id из patch
    const safePatch = { ...patch };
    delete safePatch.user_id;
    delete safePatch.updated_at;

    const nextDraft = { ...currentState.draftProfile, ...safePatch };
    const dirty = !areProfilesEqual(nextDraft, currentState.savedProfile);
    emit({
      draftProfile: nextDraft,
      dirty,
      status: currentState.status === "saved" ? "ready" : currentState.status,
      error: null,
      fieldErrors: {},
      message: dirty ? "Есть несохранённые изменения." : ""
    });
  }

  function resetDraft() {
    if (!activeUserId) return;
    emit({
      draftProfile: { ...currentState.savedProfile },
      dirty: false,
      status: profilesEnabled === true ? "ready" : "disabled",
      fieldErrors: {},
      error: null,
      message: "Изменения сброшены к последнему сохранённому состоянию."
    });
  }

  async function saveDraft(explicitDraft) {
    if (!activeUserId) {
      return { ok: false, reason: "unauthenticated" };
    }

    if (profilesEnabled !== true) {
      return { ok: false, reason: "profiles_disabled" };
    }

    const client = typeof getClient === "function" ? getClient() : null;
    if (!client || typeof client.from !== "function") {
      emit({
        status: "error",
        error: "Клиент Supabase недоступен для сохранения.",
        message: ""
      });
      return { ok: false, reason: "no_client" };
    }

    const candidate = explicitDraft ? { ...currentState.draftProfile, ...explicitDraft } : currentState.draftProfile;
    const validation = validateSurvivorProfile(candidate);
    if (!validation.ok) {
      emit({
        status: "error",
        fieldErrors: validation.errors,
        error: validation.message,
        message: ""
      });
      return { ok: false, reason: "validation_error", errors: validation.errors };
    }

    emit({
      status: "saving",
      draftProfile: { ...currentState.draftProfile, ...validation.data },
      fieldErrors: {},
      error: null,
      message: "Сохраняем в Supabase…"
    });

    try {
      let response;
      if (hasExistingRecord) {
        response = await client
          .from(PROFILE_TABLE)
          .update(validation.data)
          .eq("user_id", activeUserId)
          .select(PROFILE_COLUMNS)
          .single();
      } else {
        response = await client
          .from(PROFILE_TABLE)
          .upsert({ user_id: activeUserId, ...validation.data }, { onConflict: "user_id" })
          .select(PROFILE_COLUMNS)
          .single();
      }

      const { data, error } = response || {};
      if (error || !data) {
        // Оптимистичность без ложных сохранений: draft остаётся, savedProfile не меняется!
        emit({
          status: "error",
          dirty: !areProfilesEqual(currentState.draftProfile, currentState.savedProfile),
          error: sanitizeErrorMessage(
            error?.message,
            "Не удалось сохранить изменения в Supabase. Повторите попытку."
          ),
          message: ""
        });
        return { ok: false, reason: "save_error", error };
      }

      hasExistingRecord = true;
      const confirmed = normalizeSurvivorProfile(data);
      emit({
        status: "saved",
        savedProfile: confirmed,
        draftProfile: { ...confirmed },
        dirty: false,
        fieldErrors: {},
        error: null,
        message: "Профиль сохранён."
      });
      return { ok: true, profile: confirmed };
    } catch (err) {
      emit({
        status: "error",
        dirty: !areProfilesEqual(currentState.draftProfile, currentState.savedProfile),
        error: sanitizeErrorMessage(err?.message, "Сбой сети при сохранении профиля."),
        message: ""
      });
      return { ok: false, reason: "exception", error: err };
    }
  }

  function clearForSignOut() {
    loadSequence += 1;
    activeUserId = null;
    hasExistingRecord = false;
    const defaults = createDefaultSurvivorProfile();
    emit({
      userId: null,
      status: profilesEnabled === true ? "idle" : "disabled",
      savedProfile: defaults,
      draftProfile: { ...defaults },
      dirty: false,
      fieldErrors: {},
      error: null,
      message: ""
    });
  }

  return {
    loadForUser,
    updateDraft,
    resetDraft,
    saveDraft,
    clearForSignOut,
    getState: () => ({
      ...currentState,
      savedProfile: { ...currentState.savedProfile },
      draftProfile: { ...currentState.draftProfile },
      fieldErrors: { ...currentState.fieldErrors }
    })
  };
}
