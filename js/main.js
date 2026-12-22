import { createAuthController, validateSupabaseConfig } from "./auth-core.js";
import { createProfileController } from "./profile-core.js";
import { bindSurvivorCabinetUI } from "./cabinet-ui.js";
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
  const emailSection = document.getElementById("email-auth-section");
  const emailForm = document.getElementById("email-auth-form");
  const emailInput = document.getElementById("email-input");
  const emailSubmitButton = document.getElementById("email-submit-btn");
  const emailFeedback = document.getElementById("email-feedback");
  const feedbackBox = document.getElementById("auth-feedback");
  const profileCard = document.getElementById("profile-card");
  const profileKicker = document.getElementById("profile-kicker");
  const profileAvatar = document.getElementById("profile-avatar");
  const profileName = document.getElementById("profile-name");
  const profileMeta = document.getElementById("profile-meta");
  const signOutButton = document.getElementById("signout-btn");
  const cabinetSection = document.getElementById("survivor-cabinet");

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

  let authController = null;
  let loadedCabinetUserId = null;

  const profileController = createProfileController({
    profilesEnabled: config?.profilesEnabled === true,
    getClient: () => authController?.getClient() || null,
    onStateChange: (profileState) => {
      cabinetUI.render(profileState);
    }
  });

  const cabinetUI = bindSurvivorCabinetUI(cabinetSection, profileController);
  cabinetUI.render(profileController.getState());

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
      loginButtonLabel.textContent = isLoading
        ? state.message || "Подключение…"
        : "Войти через Discord";
    }

    if (emailSection) {
      emailSection.hidden = isSignedIn;
      emailSection.dataset.emailState = state.emailStatus;
    }

    const emailUnavailable =
      isUnconfigured || !state.emailEnabled || state.emailStatus === "disabled";
    const emailSending = state.emailStatus === "sending";
    const emailOnCooldown = state.emailCooldownRemaining > 0;

    if (emailInput) {
      emailInput.disabled = emailUnavailable || emailSending || isLoading;
    }

    if (emailSubmitButton) {
      emailSubmitButton.disabled =
        emailUnavailable || emailSending || emailOnCooldown || isLoading;
      emailSubmitButton.setAttribute("aria-busy", String(emailSending));
      if (emailSending) {
        emailSubmitButton.textContent = "Отправка…";
      } else if (emailOnCooldown) {
        emailSubmitButton.textContent = `${state.emailCooldownRemaining} с`;
      } else {
        emailSubmitButton.textContent = "Ссылка";
      }
    }

    if (emailFeedback) {
      let emailText = "";
      let emailTone = "neutral";

      if (state.emailError) {
        emailText = state.emailError;
        emailTone = "error";
      } else if (state.emailStatus === "sent" && state.emailMessage) {
        emailText = state.emailMessage;
        emailTone = "success";
      } else if (emailUnavailable && !isUnconfigured && state.emailMessage) {
        emailText = state.emailMessage;
        emailTone = "muted";
      } else if (emailSending && state.emailMessage) {
        emailText = state.emailMessage;
        emailTone = "neutral";
      }

      emailFeedback.hidden = !emailText;
      emailFeedback.dataset.tone = emailTone;
      emailFeedback.textContent = emailText;
    }

    if (profileCard) {
      profileCard.hidden = !isSignedIn;
    }

    if (cabinetSection) {
      cabinetSection.hidden = !isSignedIn;
    }

    if (isSignedIn && state.profile) {
      if (profileKicker) {
        profileKicker.textContent = state.profile.providerLabel || "Профиль";
      }
      renderAvatar(profileAvatar, state.profile);
      profileName.textContent = state.profile.displayName;
      const metaParts = [state.profile.handle, state.profile.providerId].filter(Boolean);
      profileMeta.textContent = metaParts.join(" · ");
      if (signOutButton) {
        signOutButton.disabled = isLoading;
      }

      if (state.userId && loadedCabinetUserId !== state.userId) {
        loadedCabinetUserId = state.userId;
        void profileController.loadForUser(state.userId);
      }
    } else if (!isSignedIn && loadedCabinetUserId !== null) {
      loadedCabinetUserId = null;
      profileController.clearForSignOut();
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

  authController = createAuthController({
    config,
    createClient,
    locationLike: window.location,
    onStateChange: renderState,
    onCleanUrl: cleanAuthUrlParams
  });

  loginButton?.addEventListener("click", () => {
    void authController.signInWithDiscord();
  });

  emailForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    void authController.signInWithEmail(emailInput?.value || "");
  });

  signOutButton?.addEventListener("click", () => {
    loadedCabinetUserId = null;
    profileController.clearForSignOut();
    void authController.signOut();
  });

  await authController.init();
}

void bootstrap();
