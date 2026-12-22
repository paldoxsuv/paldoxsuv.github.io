import { createAuthController, validateSupabaseConfig } from "./auth-core.js";
import { loadSupabaseCreateClient } from "./supabase-loader.js";
import { initAtmosphere } from "./atmosphere.js";

function cleanAuthUrlParams() {
  if (!window.history || typeof window.history.replaceState !== "function") return;
  const cleanUrl = `${window.location.origin}${window.location.pathname}`;
  window.history.replaceState({}, document.title, cleanUrl);
}

function renderStatusBadge(el, state) {
  if (!el) return;
  const labels = {
    loading: "Проверка…",
    unconfigured: "Auth не настроен",
    "signed-out": "Готов к входу",
    "signed-in": "В системе",
    error: "Ошибка Auth"
  };

  el.textContent = labels[state.status] || "Статус";
  el.dataset.state = state.status;
}

function renderAvatar(container, profile) {
  container.replaceChildren();

  if (profile.avatarUrl) {
    const img = document.createElement("img");
    img.src = profile.avatarUrl;
    img.alt = `Аватар ${profile.displayName}`;
    img.className = "profile-avatar-img";
    img.referrerPolicy = "no-referrer";
    img.decoding = "async";
    img.addEventListener("error", () => {
      container.replaceChildren(createInitialsNode(profile.initials));
    });
    container.appendChild(img);
    return;
  }

  container.appendChild(createInitialsNode(profile.initials));
}

function createInitialsNode(initials) {
  const span = document.createElement("span");
  span.className = "profile-avatar-fallback";
  span.textContent = initials;
  return span;
}

async function bootstrap() {
  initAtmosphere(document.getElementById("atmosphere-canvas"));

  const statusPill = document.getElementById("auth-status-pill");
  const authPanel = document.getElementById("auth-panel");
  const loginButton = document.getElementById("discord-login-btn");
  const loginButtonLabel = document.getElementById("discord-login-label");
  const feedbackBox = document.getElementById("auth-feedback");
  const profileCard = document.getElementById("profile-card");
  const profileAvatar = document.getElementById("profile-avatar");
  const profileName = document.getElementById("profile-name");
  const profileMeta = document.getElementById("profile-meta");
  const signOutButton = document.getElementById("signout-btn");

  const config = window.PALDOXSUV_CONFIG;
  const precheck = validateSupabaseConfig(config);

  let createClient = null;
  if (precheck.ok) {
    try {
      createClient = await loadSupabaseCreateClient();
    } catch {
      createClient = null;
    }
  }

  function renderState(state) {
    if (authPanel) {
      authPanel.dataset.authState = state.status;
    }
    renderStatusBadge(statusPill, state);

    const isSignedIn = state.status === "signed-in" && Boolean(state.profile);
    const isLoading = state.status === "loading";
    const isUnconfigured = state.status === "unconfigured";

    if (loginButton) {
      loginButton.hidden = isSignedIn;
      loginButton.disabled = isLoading || isUnconfigured;
      loginButton.setAttribute("aria-busy", String(isLoading));
    }

    if (loginButtonLabel) {
      if (isLoading) {
        loginButtonLabel.textContent = state.message || "Подключение…";
      } else {
        loginButtonLabel.textContent = "Войти через Discord";
      }
    }

    if (profileCard) {
      profileCard.hidden = !isSignedIn;
    }

    if (isSignedIn && state.profile) {
      renderAvatar(profileAvatar, state.profile);
      profileName.textContent = state.profile.displayName;
      const metaParts = [state.profile.handle, state.profile.providerId].filter(Boolean);
      profileMeta.textContent = metaParts.join(" · ");
      if (signOutButton) {
        signOutButton.disabled = isLoading;
      }
    }

    if (feedbackBox) {
      let text = "";
      let tone = "neutral";

      if (state.error) {
        text = state.error;
        tone = "error";
      } else if (isUnconfigured) {
        text =
          state.message ||
          "Supabase Auth ещё не настроен. Укажите публичный URL и publishable key в config.js — вход не симулируется.";
        tone = "warning";
      } else if (isLoading && state.message) {
        text = state.message;
        tone = "neutral";
      }

      feedbackBox.hidden = !text;
      feedbackBox.dataset.tone = tone;
      feedbackBox.textContent = text;
    }
  }

  const controller = createAuthController({
    config,
    createClient,
    locationLike: window.location,
    onStateChange: renderState,
    onCleanUrl: cleanAuthUrlParams
  });

  loginButton?.addEventListener("click", () => {
    void controller.signInWithDiscord();
  });

  signOutButton?.addEventListener("click", () => {
    void controller.signOut();
  });

  await controller.init();
}

void bootstrap();
