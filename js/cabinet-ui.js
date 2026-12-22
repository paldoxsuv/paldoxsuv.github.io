/**
 * UI-привязка личного кабинета выжившего к DOM.
 * Использует только textContent / value / checked (без innerHTML).
 */

function formatUpdatedAt(isoString) {
  if (!isoString) return "";
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString("ru-RU", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return "";
  }
}

export function bindSurvivorCabinetUI(root, controller) {
  if (!root || !controller) return { render() {} };

  const form = root.querySelector("#cabinet-form");
  const statusTag = root.querySelector("#cabinet-status-tag");
  const callsignInput = root.querySelector("#cabinet-callsign");
  const robloxInput = root.querySelector("#cabinet-roblox");
  const languageSelect = root.querySelector("#cabinet-language");
  const playstyleSelect = root.querySelector("#cabinet-playstyle");
  const regionSelect = root.querySelector("#cabinet-region");
  const prepCallsign = root.querySelector("#prep-callsign-set");
  const prepRoblox = root.querySelector("#prep-roblox-added");
  const prepStyle = root.querySelector("#prep-style-chosen");
  const prepPrivacy = root.querySelector("#prep-privacy-reviewed");
  const progressText = root.querySelector("#cabinet-checklist-progress");
  const saveButton = root.querySelector("#cabinet-save-btn");
  const resetButton = root.querySelector("#cabinet-reset-btn");
  const feedbackBox = root.querySelector("#cabinet-feedback");
  const updatedText = root.querySelector("#cabinet-updated-at");

  function collectDraftFromInputs() {
    return {
      callsign: callsignInput?.value ?? "",
      roblox_username: robloxInput?.value ?? "",
      preferred_language: languageSelect?.value ?? "ru",
      playstyle: playstyleSelect?.value ?? "solo",
      region: regionSelect?.value ?? "europe",
      prep_callsign_set: Boolean(prepCallsign?.checked),
      prep_roblox_added: Boolean(prepRoblox?.checked),
      prep_style_chosen: Boolean(prepStyle?.checked),
      prep_privacy_reviewed: Boolean(prepPrivacy?.checked)
    };
  }

  function handleFieldChange() {
    controller.updateDraft(collectDraftFromInputs());
  }

  callsignInput?.addEventListener("input", handleFieldChange);
  robloxInput?.addEventListener("input", handleFieldChange);
  languageSelect?.addEventListener("change", handleFieldChange);
  playstyleSelect?.addEventListener("change", handleFieldChange);
  regionSelect?.addEventListener("change", handleFieldChange);
  prepCallsign?.addEventListener("change", handleFieldChange);
  prepRoblox?.addEventListener("change", handleFieldChange);
  prepStyle?.addEventListener("change", handleFieldChange);
  prepPrivacy?.addEventListener("change", handleFieldChange);

  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    void controller.saveDraft(collectDraftFromInputs());
  });

  resetButton?.addEventListener("click", () => {
    controller.resetDraft();
  });

  function render(state) {
    const isBusy = state.status === "loading" || state.status === "saving";
    const isDisabled = !state.enabled || state.status === "disabled";
    const draft = state.draftProfile;

    root.dataset.cabinetStatus = state.status;

    if (statusTag) {
      const labels = {
        idle: "Приватный профиль",
        disabled: "Ожидает миграцию",
        loading: "Загрузка…",
        ready: state.dirty ? "Не сохранено" : "Синхронизировано",
        saving: "Сохранение…",
        saved: "Сохранено",
        error: "Ошибка"
      };
      statusTag.textContent = labels[state.status] || "Профиль";
      statusTag.dataset.status = state.status;
    }

    if (callsignInput && callsignInput.value !== draft.callsign) {
      callsignInput.value = draft.callsign;
    }
    if (robloxInput && robloxInput.value !== draft.roblox_username) {
      robloxInput.value = draft.roblox_username;
    }
    if (languageSelect && languageSelect.value !== draft.preferred_language) {
      languageSelect.value = draft.preferred_language;
    }
    if (playstyleSelect && playstyleSelect.value !== draft.playstyle) {
      playstyleSelect.value = draft.playstyle;
    }
    if (regionSelect && regionSelect.value !== draft.region) {
      regionSelect.value = draft.region;
    }
    if (prepCallsign) prepCallsign.checked = Boolean(draft.prep_callsign_set);
    if (prepRoblox) prepRoblox.checked = Boolean(draft.prep_roblox_added);
    if (prepStyle) prepStyle.checked = Boolean(draft.prep_style_chosen);
    if (prepPrivacy) prepPrivacy.checked = Boolean(draft.prep_privacy_reviewed);

    const completedCount = [
      draft.prep_callsign_set,
      draft.prep_roblox_added,
      draft.prep_style_chosen,
      draft.prep_privacy_reviewed
    ].filter(Boolean).length;

    if (progressText) {
      progressText.textContent = `${completedCount} / 4`;
    }

    const lockFields = isDisabled || isBusy;
    for (const el of [
      callsignInput,
      robloxInput,
      languageSelect,
      playstyleSelect,
      regionSelect,
      prepCallsign,
      prepRoblox,
      prepStyle,
      prepPrivacy
    ]) {
      if (el) el.disabled = lockFields;
    }

    if (callsignInput) {
      callsignInput.setAttribute("aria-invalid", String(Boolean(state.fieldErrors?.callsign)));
    }
    if (robloxInput) {
      robloxInput.setAttribute("aria-invalid", String(Boolean(state.fieldErrors?.roblox_username)));
    }

    if (saveButton) {
      saveButton.disabled = isDisabled || isBusy;
      saveButton.setAttribute("aria-busy", String(state.status === "saving"));
      saveButton.textContent = state.status === "saving" ? "Сохранение…" : "Сохранить";
    }

    if (resetButton) {
      resetButton.disabled = isDisabled || isBusy || !state.dirty;
    }

    if (feedbackBox) {
      let text = "";
      let tone = "neutral";

      if (state.error) {
        text = state.error;
        tone = "error";
      } else if (state.status === "saved" && state.message) {
        text = state.message;
        tone = "success";
      } else if (isDisabled && state.message) {
        text = state.message;
        tone = "warning";
      } else if (state.message) {
        text = state.message;
        tone = "neutral";
      }

      feedbackBox.hidden = !text;
      feedbackBox.dataset.tone = tone;
      feedbackBox.textContent = text;
    }

    if (updatedText) {
      const formatted = formatUpdatedAt(state.savedProfile?.updated_at);
      updatedText.hidden = !formatted;
      updatedText.textContent = formatted ? `Обновлено: ${formatted}` : "";
    }
  }

  return { render };
}
