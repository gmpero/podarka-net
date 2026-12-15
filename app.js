import { clearGameActivity } from "./src/game-activity.js";
import { initAchievements, resetAchievementUI } from "./src/achievements.js";
import { initAgreement } from "./src/agreement.js";
import "./src/loader.js";
import { $ } from "./src/dom.js";
import { state, save, resetProgress } from "./src/state.js";
import { initCaptcha, bindCaptcha } from "./src/captcha.js";
import { initCards, clearOpenCard } from "./src/cards.js";
import { initChat, cancelReply, scheduleReply } from "./src/chat.js";
import { initAudio, stopJackpotSound } from "./src/audio.js";
import { showVictory, stopVictoryDisplay, initVictory } from "./src/victory.js";
import { renderScreen, selectTab, showGameWelcome, renderChallenge } from "./src/navigation.js";
import { connectNavigation } from "./src/navigation-hooks.js";
import { initWheel, cancelWheel, setWheelPosition, resumeSpin, finishSpin } from "./src/games/wheel.js";
import { cancelChallengeAnimation, resumeChallengeAnimation, leaveSlot } from "./src/games/slot.js";
import { resumeBoxOpening } from "./src/games/boxes.js";
import { closeRobotCheck, initRobotCheck } from "./src/robot-check.js";
import { closeAdblockDialogs, initAdblock } from "./src/adblock.js";

connectNavigation({ renderScreen, selectTab, refreshChallenge: renderChallenge });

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
  showVictory();
  renderScreen();
  if (state.captchaDone && state.gamesUnlocked) showGameWelcome(state.activeTab);
});
$("reset").addEventListener("click", reset);

bindCaptcha();
initAgreement();
initVictory();
initAchievements();
initCaptcha();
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
  scheduleReply();
});

document.dispatchEvent(new Event("game-ready"));
