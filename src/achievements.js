import { CONFIG } from "../game.config.js";
import { ACHIEVEMENTS, ACHIEVEMENT_TEXT, NEW_ACHIEVEMENTS } from "./content/achievements.js";
import { $ } from "./dom.js";
import { state, save } from "./state.js";
import { highestLevelBalance, totals, archiveAvailable } from "./levels.js";
import { isVip } from "./game-variants.js";
import { VIP_STREAK_LINES } from "./content/vip.js";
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
  if (state.achievements[id]) return false;
  state.achievements[id] = true;
  notifications.push(id);
  return true;
}

export function recordVipOutcome(game, outcome) {
  if (!isVip(state) || state.achievements.vipLoss) return;
  if (outcome === "lose") {
    state.events.vipStreak = 0;
    if (game === "wheel" || game === "boxes") unlock("vipLoss");
    return;
  }
  const streak = state.events.vipStreak = (state.events.vipStreak ?? 0) + 1;
  const text = VIP_STREAK_LINES[streak];
  if (!text || state.events.vipStreakMessages?.[streak]) return;
  (state.events.vipStreakMessages ??= {})[streak] = true;
  state.incoming.push({ type: "bot", text, chatStep: state.chatStep, order: state.support.messages.length });
  if (state.activeTab !== "chat") state.unread++;
}

function expansionOpen() {
  return state.global.unlocked.includes(2);
}

function checkAccountAchievements() {
  if (!expansionOpen()) return false;
  const { ARMORED_HITS, BALANCE_TARGET } = CONFIG.achievements;
  const locals = [state, ...Object.values(state.global.snapshots)];
  const earned = [
    ["armored100", () => totals(state).armoredHits >= ARMORED_HITS],
    ["bankroll", () => highestLevelBalance(state) >= BALANCE_TARGET],
    ["timeParadox", () => locals.some(local => {
      const round = local.slot.round;
      return round?.rewindUsed && !round.rewind && ["jackpot", "real"].includes(round.outcome);
    })],
    ["threeBoxes", () => locals.some(local => {
      const round = local.boxes.round;
      return round?.mode === "level2" && Object.keys(round.opened ?? {}).length === 3;
    })],
    ["compassFull", () => locals.some(local => local.events.compassFull)],
    ["scratchedBomb", () => locals.some(local => local.scratch.level2LostPrizes > 0)],
    ["finalPassword", () => state.global.finished],
  ];
  let changed = false;
  for (const [id, eligible] of earned) {
    if (!state.achievements[id] && eligible()) {
      unlock(id);
      changed = true;
    }
  }
  return changed;
}

function checkSlotAchievement(spins = totals(state).slot) {
  if (spins >= CONFIG.slot.PRIZE_SPINS) unlock("slot");
}

export function checkScritchyAchievements() {
  const checks = state.scratch.special;
  if (state.slot.adDefense?.installed) unlock("adblock");
  if (checks?.checkAt.length && checks.checksPassed >= checks.checkAt.length) unlock("human");
}

export function recordEvent(event, game) {
  const { SUPPORT_GRANTS, GAME_ATTEMPTS } = CONFIG.achievements;
  if (["jackpot", "hammer"].includes(event) || (event === "story" && state.global.current === 1) ||
      (NEW_ACHIEVEMENTS.includes(event) && expansionOpen())) unlock(event);
  if (state.global.current === 1 && (event === "card" || event === "story" ||
      (event === "attempt" && !state.achievements.cards && state.cardActivated))) {
    const needed = state.welcomeCardCount + (CONFIG.cards.SPAWN_ON_LOW_BALANCE ? CONFIG.cards.LIMIT : 0);
    const redeemed = Number(Boolean(state.welcomeCardCount && state.cardActivated)) + state.recoveryCards.filter(card => card.redeemed).length;
    if (redeemed >= needed) unlock("cards");
  }
  if (event === "support" && totals(state).support >= SUPPORT_GRANTS) unlock("support");
  if (event === "attempt") {
    const { wheel, slot, boxes, scratch } = totals(state);
    if (game === "slot") checkSlotAchievement(slot);
    if ([wheel, slot, boxes, scratch].every(count => count >= GAME_ATTEMPTS)) unlock("games");
  }
  checkAccountAchievements();
}

export function renderAchievementUI(hub) {
  if (checkAccountAchievements()) save();
  $("achievement-paper").hidden = !hub || (!expansionOpen() && !state.storyComplete && !Object.keys(state.achievements).length);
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
  if (checkAccountAchievements()) save();
  document.addEventListener("close", () => renderAchievementUI(!$("games").hidden), true);
  $("achievement-title").textContent = ACHIEVEMENT_TEXT.TITLE;
  $("achievement-department").textContent = ACHIEVEMENT_TEXT.DEPARTMENT;
  $("achievement-footnote").textContent = ACHIEVEMENT_TEXT.FOOTNOTE;
  $("achievement-paper").addEventListener("click", () => {
    if (checkAccountAchievements()) save();
    $("credits-replay").hidden = state.global.current < 3 || !state.global.finished;
    const entries = Object.entries(ACHIEVEMENTS).filter(([id]) =>
      id === "vipLoss" ? state.global.unlocked.includes(4) :
        !NEW_ACHIEVEMENTS.includes(id) ||
        (expansionOpen() && ((id !== "deep" && id !== "finalPassword") || state.achievements[id])));
    $("achievement-count").textContent = entries.filter(([id]) => state.achievements[id]).length + " / " + entries.length;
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
    $("usb-drive").hidden = !archiveAvailable(state);
    $("usb-drive").classList.toggle("vip-drive", state.global.current === 3);
    $("usb-drive").setAttribute("aria-label", state.global.current === 3 ? "Золотая флешка" : "Флешка");
    $("achievement-dialog").showModal();
  });
}
