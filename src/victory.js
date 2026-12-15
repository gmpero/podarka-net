import { pauseAchievementToast } from "./achievements.js";
import { HAMMER_TEXT } from "./content/games.js";
import { CONFIG } from "../game.config.js";
import { $ } from "./dom.js";
import { renderScreen } from "./navigation-hooks.js";
import { state, save } from "./state.js";
import { isVictoryActive } from "./rules.js";
import { playEffect } from "./audio.js";

let victoryTimeout;

function victoryActive() {
  return isVictoryActive(state);
}

function stopVictoryDisplay() {
  clearTimeout(victoryTimeout);
  $("victory").hidden = true;
}

function showVictory(withSound = false) {
  stopVictoryDisplay();
  if (!victoryActive()) return;
  const remaining = state.victory.until - Date.now();
  if (state.victory.kind !== "win" && $("startup-loader").hidden) {
    pauseAchievementToast();
    const { game, kind, payout } = state.victory;
    const isHammer = kind === "hammer";
    $("hammer-reward-copy").hidden = !isHammer;
    $("victory-digit").textContent = kind === "real" ? "+" + payout : isHammer ? "" : state.digits[game];
    if (isHammer) {
      const hammer = new Image();
      hammer.src = "assets/images/games/item-hammer.png";
      hammer.alt = HAMMER_TEXT.NAME;
      $("victory-digit").append(hammer);
      $("hammer-reward-title").textContent = HAMMER_TEXT.TITLE;
      $("hammer-reward-tip").textContent = HAMMER_TEXT.TIP;
    }
    $("victory-label").tabIndex = isHammer ? 0 : -1;
    $("victory-label").textContent = kind === "real" ? "НАСТОЯЩИЙ ДЖЕКПОТ!" : isHammer ? HAMMER_TEXT.CONTINUE : "Джекпот! Цифра подарка получена";
    $("victory").dataset.kind = kind ?? "story";
    $("victory").hidden = false;
    if (isHammer) $("victory-label").focus({ preventScroll: true });
  }
  if (withSound && $("startup-loader").hidden) playEffect(state.victory.kind === "win" ? "coin" : "jackpot");
  if (state.victory.kind === "hammer") return;
  victoryTimeout = setTimeout(() => {
    stopVictoryDisplay();
    delete state.victory;
    save();
    renderScreen();
  }, remaining);
}

function celebrateJackpot(game, kind = "story", payout = 0) {
  state.victory = { until: kind === "hammer" ? Number.MAX_SAFE_INTEGER : Date.now() + (kind === "win" ? CONFIG.progression.WIN_MS : CONFIG.progression.VICTORY_MS), jackpot: kind !== "win", game, kind, payout };
  showVictory(true);
}

function initVictory() {
  $("victory").addEventListener("click", event => {
    if (state.victory?.kind !== "hammer") return;
    event.stopPropagation();
    delete state.victory;
    stopVictoryDisplay();
    save();
    renderScreen();
  });
}

export { initVictory, celebrateJackpot, victoryActive, showVictory, stopVictoryDisplay };
