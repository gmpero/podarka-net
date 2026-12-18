import { CONFIG } from "../game.config.js";
import { playEffect } from "./audio.js";
import { ADBLOCK_TEXT } from "./content/adblock.js";
import { $ } from "./dom.js";
import { renderScreen } from "./navigation-hooks.js";
import { state, save } from "./state.js";
import { clearValeraAds } from "./valera-ads.js";
import { checkScritchyAchievements } from "./achievements.js";

let installation;
let timer;

export function canInstallAdblock() {
  if (state.global.current !== 1) return false;
  const defense = state.slot.adDefense;
  return Boolean(state.scratch.special?.licensed && defense?.active && !defense.installed);
}

export function showScratchLicense() {
  const special = state.scratch.special;
  if (state.activeTab !== "scratch" || !special?.licensed || special.licenseAcknowledged || state.slot.adDefense?.installed ||
      !$("startup-loader").hidden || document.querySelector("dialog[open]")) return;
  $("scratch-license").showModal();
  if (special.licenseSoundPending) {
    delete special.licenseSoundPending;
    save();
    playEffect("jackpot");
  }
}

function acknowledgeLicense() {
  if (state.scratch.special?.licensed) {
    state.scratch.special.licenseAcknowledged = true;
    save();
  }
  $("scratch-license").close();
}

function renderInstaller(phase) {
  $("adblock-title").textContent = phase === "done" ? ADBLOCK_TEXT.COMPLETE : ADBLOCK_TEXT.INSTALLER;
  $("adblock-setup").hidden = phase !== "ready";
  $("adblock-installing").hidden = phase === "ready";
  $("adblock-spinner").hidden = phase !== "installing";
  $("adblock-complete").hidden = phase !== "done";
  $("adblock-cancel").hidden = phase !== "ready";
  $("adblock-start").hidden = phase !== "ready";
  $("adblock-start").disabled = phase !== "ready";
  $("adblock-close").disabled = phase === "installing";
  $("adblock-done").hidden = phase !== "done";
}

function stopInstallation() {
  clearTimeout(timer);
  installation = undefined;
}

export function closeAdblockDialogs() {
  stopInstallation();
  for (const id of ["scratch-license", "adblock-installer"]) {
    const dialog = $(id);
    if (dialog.open) dialog.close();
  }
}

function focusMenu() {
  if (state.activeTab !== "games") return;
  const install = $("open-adblock");
  if (!install.hidden) install.focus({ preventScroll: true });
  else $("challenge-list").querySelector("button")?.focus({ preventScroll: true });
}

function openInstaller() {
  if (state.activeTab !== "games" || !canInstallAdblock() || document.querySelector("dialog[open]")) return;
  const special = state.scratch.special;
  $("adblock-human-status").textContent = special.checksPassed === special.checkAt.length
    ? "✓ Проверка на человечность пройдена."
    : "Проверка на человечность ещё не завершена.";
  renderInstaller("ready");
  $("adblock-installer").showModal();
  playEffect("valera-ad");
}

function renderProgress(percent) {
  $("adblock-progress").value = percent;
  $("adblock-percent").textContent = Math.floor(percent) + "%";
  const index = CONFIG.adblock.STAGE_ENDS.findIndex(end => percent < end);
  const line = percent >= 100 ? ADBLOCK_TEXT.INSTALLED : ADBLOCK_TEXT.STAGES[index];
  if ($("adblock-stage").textContent !== line) $("adblock-stage").textContent = line;
}

function installationProgress(elapsed) {
  const { INSTALL_MS, UPDATE_MS, PAUSES } = CONFIG.adblock;
  for (const [percent, duration] of PAUSES) {
    const startsAt = INSTALL_MS * percent / 100;
    if (elapsed < startsAt) {
      return { percent: 100 * elapsed / INSTALL_MS, delay: Math.min(UPDATE_MS, startsAt - elapsed) };
    }
    if (elapsed < startsAt + duration) return { percent, delay: startsAt + duration - elapsed };
    elapsed -= duration;
  }
  return { percent: Math.min(100, 100 * elapsed / INSTALL_MS), delay: Math.min(UPDATE_MS, INSTALL_MS - elapsed) };
}

function updateInstallation(run) {
  if (installation !== run || run.pausedAt !== null || document.hidden) return;
  if (!canInstallAdblock() || state.slot.adDefense !== run.defense || state.activeTab !== "games") {
    closeAdblockDialogs();
    return;
  }
  const { percent, delay } = installationProgress(performance.now() - run.startedAt);
  if (percent < 100) {
    renderProgress(percent);
    timer = setTimeout(() => updateInstallation(run), Math.max(1, Math.ceil(delay)));
    return;
  }
  stopInstallation();
  run.defense.installed = true;
  run.defense.active = false;
  checkScritchyAchievements();
  save();
  clearValeraAds();
  renderProgress(100);
  renderInstaller("done");
  $("adblock-done").focus();
  playEffect("achievement");
  renderScreen();
}

function startInstallation() {
  if (installation || document.hidden || state.activeTab !== "games" || !$("adblock-installer").open || !canInstallAdblock()) return;
  installation = { defense: state.slot.adDefense, startedAt: performance.now(), pausedAt: null };
  renderInstaller("installing");
  $("adblock-installing").focus();
  playEffect("coin");
  updateInstallation(installation);
}

function syncVisibility() {
  if (!installation) return;
  const now = performance.now();
  if (document.hidden) {
    installation.pausedAt ??= now;
    clearTimeout(timer);
  } else if (installation.pausedAt !== null) {
    installation.startedAt += now - installation.pausedAt;
    installation.pausedAt = null;
    updateInstallation(installation);
  }
}

export function initAdblock() {
  $("scratch-license-title").textContent = ADBLOCK_TEXT.NAME;
  $("adblock-name").textContent = ADBLOCK_TEXT.NAME;
  $("scratch-license-key").textContent = $("adblock-key").textContent = CONFIG.adblock.KEY;
  $("claim-scratch-license").addEventListener("click", acknowledgeLicense);
  $("scratch-license").addEventListener("cancel", event => {
    event.preventDefault();
    acknowledgeLicense();
  });
  const installer = $("adblock-installer");
  const leaveInstaller = () => {
    if (!installation) installer.close();
  };
  installer.addEventListener("cancel", event => {
    event.preventDefault();
    leaveInstaller();
  });
  installer.addEventListener("close", () => {
    if (installer.open) return;
    stopInstallation();
    focusMenu();
  });
  $("open-adblock").addEventListener("click", openInstaller);
  $("adblock-start").addEventListener("click", startInstallation);
  for (const id of ["adblock-cancel", "adblock-close", "adblock-done"]) $(id).addEventListener("click", leaveInstaller);
  document.addEventListener("visibilitychange", syncVisibility);
}
