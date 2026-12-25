import { initArchive } from './src/archive.js';
import { clearGameActivity, gameEffectRunning } from "./src/game-activity.js";
import { initAchievements, recordEvent, resetAchievementUI } from "./src/achievements.js";
import { initAgreement } from "./src/agreement.js";
import { showLevelLoading } from "./src/loader.js";
import { $ } from "./src/dom.js";
import { state, save, resetProgress } from "./src/state.js";
import { initCaptcha, bindCaptcha } from "./src/captcha.js";
import { initCards, clearOpenCard } from "./src/cards.js";
import { initChat, cancelReply, scheduleReply } from "./src/chat.js";
import { beginLevelMusic, initAudio, stopJackpotSound, syncMusicZone } from "./src/audio.js";
import { showVictory, stopVictoryDisplay, initVictory } from "./src/victory.js";
import { renderScreen, selectTab, showGameWelcome, renderChallenge } from "./src/navigation.js";
import { connectNavigation } from "./src/navigation-hooks.js";
import { initWheel, cancelWheel, setWheelPosition, resumeSpin, finishSpin } from "./src/games/wheel.js";
import { cancelChallengeAnimation, resumeChallengeAnimation, leaveSlot } from "./src/games/slot.js";
import { resumeBoxOpening } from "./src/games/boxes.js";
import { closeRobotCheck, initRobotCheck } from "./src/robot-check.js";
import { closeAdblockDialogs, initAdblock } from "./src/adblock.js";
import { initItemReward } from "./src/item-ui.js";
import { compassDragging } from "./src/games/wheel-compass.js";
import { storyIsAdvancing } from "./src/chat-events.js";
import { armoredIntroPending } from "./src/games/armored-valera.js";
import { setLevelTheme } from "./src/level-theme.js";
import { initCredits, prepareCredits, resumeCredits } from "./src/credits.js";

connectNavigation({ renderScreen, selectTab, refreshChallenge: renderChallenge });
setLevelTheme(state.global.current);

document.addEventListener("keydown", event => {
  if (event.key === "Tab") document.documentElement.classList.add("keyboard-navigation");
}, { capture: true });
document.addEventListener("pointerdown", () => {
  document.documentElement.classList.remove("keyboard-navigation");
}, { capture: true });

function reset() {
  if (!window.confirm("Сбросить прогресс и начать заново?")) return;
  cancelWheel();
  cancelReply();
  cancelChallengeAnimation();
  closeRobotCheck();
  closeAdblockDialogs();
  stopVictoryDisplay();
  resetAchievementUI();
  clearGameActivity();
  stopJackpotSound();
  clearOpenCard();
  leaveSlot(true);
  resetProgress();
  initCaptcha();
  setWheelPosition(state.position);
  save();
  renderScreen();
}

for (const tab of $("navigation").querySelectorAll("[data-tab]")) {
  tab.addEventListener("click", () => selectTab(tab.dataset.tab));
}
for (const id of ["return-with-number", "wheel-help", "challenge-help"]) {
  $(id).addEventListener("click", () => selectTab("chat"));
}
document.addEventListener("game-visible", () => {
  trackVisiblePlayTime();
  showVictory();
  renderLevel();
  resumeCredits();
  if (state.captchaDone && state.gamesUnlocked) showGameWelcome(state.activeTab);
});

function trackVisiblePlayTime() {
  let last = performance.now();
  let visible = !document.hidden;
  let statistics = state.global.playStatistics;
  let unsaved = 0;
  function sample(flush = false) {
    const now = performance.now();
    if (statistics !== state.global.playStatistics) {
      statistics = state.global.playStatistics;
      unsaved = 0;
      last = now;
    }
    if (visible && !state.global.credits?.mode) {
      const elapsed = Math.max(0, Math.round(now - last));
      if (elapsed < 2000) {
        statistics.activeMs += elapsed;
        unsaved += elapsed;
      }
    }
    visible = !document.hidden;
    last = now;
    if (unsaved && (flush || unsaved >= 15000) && save()) unsaved = 0;
  }
  let timer;
  function syncTimer() {
    clearInterval(timer);
    if (!document.hidden) {
      timer = setInterval(sample, 1000);
      timer.unref?.();
    }
  }
  syncTimer();
  document.addEventListener("visibilitychange", () => {
    sample(true);
    syncTimer();
  });
  globalThis.addEventListener?.("pagehide", () => sample(true));
}
function renderLevel() {
  if (state.global.current >= 3) prepareCredits();
  if (state.global.current === 3 && !state.achievements.deep) {
    recordEvent("deep");
    save();
  }
  if (!state.pendingSpin) setWheelPosition(state.position);
  renderScreen();
  scheduleReply();
}
$("reset").addEventListener("click", reset);

bindCaptcha();
initAgreement();
initVictory();
initItemReward();
initAchievements();
initCredits();
if (state.global.current >= 3) prepareCredits();
initArchive(renderLevel, (level, complete, duration) => {
  if (level === 3) prepareCredits();
  showLevelLoading(level, complete, duration);
}, () => !$("startup-loader").hidden || compassDragging() ||
  gameEffectRunning(state.activeTab) || storyIsAdvancing() || state.replyAt !== null ||
  (state.activeTab === "slot" && armoredIntroPending()), beginLevelMusic);
initCaptcha();
syncMusicZone("intro");
initAudio();
initChat();
initWheel();
initCards();
initRobotCheck();
initAdblock();
resumeChallengeAnimation();
resumeBoxOpening();
setWheelPosition(state.position);
save();
renderScreen();
resumeSpin();
scheduleReply();

document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (state.pendingSpin?.endAt <= Date.now()) finishSpin();
  if (state.slot.round?.rewind) resumeChallengeAnimation();
  scheduleReply();
});

document.dispatchEvent(new Event("game-ready"));
