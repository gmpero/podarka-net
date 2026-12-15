import { CONFIG } from "../game.config.js";
import { ACHIEVEMENTS, ACHIEVEMENT_TEXT } from "./content/achievements.js";
import { $ } from "./dom.js";
import { state } from "./state.js";
import { isVictoryActive } from "./rules.js";
import { playEffect } from "./audio.js";

const notifications = [];
let timeout;
let activeToast;

function achievementIcon(path) {
  const image = new Image();
  image.className = "achievement-icon";
  image.src = path;
  image.alt = "";
  return image;
}

function unlock(id) {
  if (state.achievements[id]) return;
  state.achievements[id] = true;
  notifications.push(id);
}

function completedSlotSpins() {
  return state.slot.attempts - Number(Boolean(state.slot.round?.endAt));
}

function checkSlotAchievement() {
  if (completedSlotSpins() >= CONFIG.slot.PRIZE_SPINS) unlock("slot");
}

export function checkScritchyAchievements() {
  const checks = state.scratch.special;
  if (state.slot.adDefense?.installed) unlock("adblock");
  if (checks?.checkAt.length && checks.checksPassed >= checks.checkAt.length) unlock("human");
}

export function recordEvent(event, game) {
  const { SUPPORT_GRANTS, GAME_ATTEMPTS } = CONFIG.achievements;
  if (event === "story" || event === "jackpot" || event === "hammer") unlock(event);
  if (event === "card" || event === "story" || (event === "attempt" && !state.achievements.cards && state.cardActivated)) {
    const needed = state.welcomeCardCount + (CONFIG.cards.SPAWN_ON_LOW_BALANCE ? CONFIG.cards.LIMIT : 0);
    const redeemed = Number(Boolean(state.welcomeCardCount && state.cardActivated)) + state.recoveryCards.filter(card => card.redeemed).length;
    if (redeemed >= needed) unlock("cards");
  }
  if (event === "support" && state.recoveryReplies >= SUPPORT_GRANTS) unlock("support");
  if (event === "attempt") {
    if (game === "slot") checkSlotAchievement();
    if ([state.spinCount, completedSlotSpins(), state.boxes.attempts, state.scratch.attempts - Number(Boolean(state.scratch.round && !state.scratch.round.result))].every(count => count >= GAME_ATTEMPTS)) unlock("games");
  }
}

export function renderAchievementUI(hub) {
  $("achievement-paper").hidden = !hub || !Object.keys(state.achievements).length;
  if (timeout || !notifications.length || !$("startup-loader").hidden ||
      document.querySelector("dialog[open]") || (isVictoryActive(state) && state.victory.kind !== "win")) return;
  activeToast = notifications.shift();
  const [icon, name] = ACHIEVEMENTS[activeToast];
  const toast = $("achievement-toast");
  toast.replaceChildren(achievementIcon(icon), ACHIEVEMENT_TEXT.TOAST + " " + name);
  toast.hidden = false;
  playEffect("achievement");
  timeout = setTimeout(() => {
    timeout = undefined;
    activeToast = undefined;
    toast.hidden = true;
    renderAchievementUI(!$("games").hidden);
  }, CONFIG.achievements.TOAST_MS);
}

export function pauseAchievementToast() {
  if (!activeToast) return;
  notifications.unshift(activeToast);
  clearTimeout(timeout);
  timeout = undefined;
  activeToast = undefined;
  $("achievement-toast").hidden = true;
}

export function resetAchievementUI() {
  clearTimeout(timeout);
  timeout = undefined;
  activeToast = undefined;
  notifications.length = 0;
  $("achievement-toast").hidden = true;
}

export function initAchievements() {
  checkSlotAchievement();
  checkScritchyAchievements();
  document.addEventListener("close", () => renderAchievementUI(!$("games").hidden), true);
  $("achievement-title").textContent = ACHIEVEMENT_TEXT.TITLE;
  $("achievement-department").textContent = ACHIEVEMENT_TEXT.DEPARTMENT;
  $("achievement-footnote").textContent = ACHIEVEMENT_TEXT.FOOTNOTE;
  $("achievement-paper").addEventListener("click", () => {
    const entries = Object.entries(ACHIEVEMENTS);
    $("achievement-count").textContent = Object.keys(state.achievements).length + " / " + entries.length;
    $("achievement-list").replaceChildren(...entries.map(([id, [icon, name, domain, describe]]) => {
      const row = document.createElement("li");
      const copy = document.createElement("div");
      const title = document.createElement("strong");
      const detail = document.createElement("p");
      const earned = state.achievements[id];
      title.textContent = earned ? name : ACHIEVEMENT_TEXT.LOCKED;
      detail.textContent = earned ? describe(CONFIG) : domain;
      copy.append(title, detail);
      row.append(achievementIcon(earned ? icon : "assets/images/ui/achievement-question.png"), copy);
      return row;
    }));
    $("achievement-dialog").showModal();
  });
}
