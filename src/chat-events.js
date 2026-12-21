import { gameEffectRunning } from "./game-activity.js";
import { CONFIG } from "../game.config.js";
import { CHAT_SERIES } from "./content/chat.js";
import { SCRITCHY_AD } from "./content/valera-ads.js";
import { MATH_AD } from "./content/level-wheel.js";
import { ROBOT_CHECK } from "./content/robot-check.js";
import { $ } from "./dom.js";
import { state, save } from "./state.js";
import { playEffect } from "./audio.js";
import { isVictoryActive } from "./rules.js";
import { personalization } from "./personalization.js";
import { FEMALE_GUEST_LINES } from "./content/chat.js";
import { LEVEL_STORY, SECOND_LEVEL_STORY_REVISION } from "./content/level-story.js";
import { LEVEL_BOXES } from "./content/level-boxes.js";
import { giftNumber } from "./progression.js";
import { issueArchivePassword } from "./state.js";
import { recordEvent, renderAchievementUI } from "./achievements.js";
import { renderScreen } from "./navigation-hooks.js";
import { openCredits } from "./credits.js";

let previousTick;
let lastState;
const sounds = new Set();
const announced = new Set();

export function renderChatBadge() {
  const badge = $("chat-badge");
  badge.textContent = String(state.unread);
  badge.hidden = state.unread === 0;
}

export function markChatRead() {
  sounds.clear();
  if (!state.unread) return;
  state.unread = 0;
  save();
  renderChatBadge();
}

function finaleHintNeeded() {
  return state.global.current === 1 && state.storyComplete && !state.events.diskFound &&
    !(state.hints.dossier?.index >= 2 || state.hints.jackpot?.index >= 2);
}

function canSend(id, recoveryCard) {
  if (id === "recoveryCard") {
    return state.hints.recoveryCard?.index >= 2 || recoveryCard?.hintActiveMs >= CONFIG.chat.CARD_HINT_ACTIVE_MS;
  }
  if (id === "slot") return state.slot.attempts - Number(Boolean(state.slot.round?.endAt)) >= CONFIG.slot.HINT_SPINS && !state.hammer.earned && !("slot" in state.digits);
  return state.hints.finale?.index >= 1 || (finaleHintNeeded() && state.postStoryMs >= CONFIG.chat.POST_STORY_HINT_MS);
}

function seriesLines(id) {
  const [name, lines, reply] = CHAT_SERIES[id];
  const messages = lines.map((line, index) => ["guest",
    (personalization.gender === "female" && FEMALE_GUEST_LINES[id]?.[index]) || line, name]);
  messages.unshift(["system", id === "finale" ? name + " присоединился к чату." : "К чату подключился " + name]);
  return [...messages, ["system", id === "finale" ? name + " заблокирован." : name + " забанен"], ["bot", reply, "admin"]];
}

function flushChatSounds() {
  if (state.pendingSpin || state.slot.round?.endAt || isVictoryActive(state) || gameEffectRunning(state.activeTab) || document.hidden) return;
  const id = sounds.values().next().value;
  if (!id) return;
  sounds.delete(id);
  if (state.activeTab !== "chat") playEffect("message");
}

function addIncoming(id, type, text, name) {
  state.incoming.push({ type, text, name, chatStep: state.chatStep, order: state.support.messages.length });
  if (state.activeTab !== "chat" && type !== "system" && type !== "user") {
    state.unread++;
    if (!announced.has(id)) {
      announced.add(id);
      sounds.add(id);
    }
    renderChatBadge();
  }
}

function storyScene() {
  const level = state.global.current;
  if (level === 3 && state.events.vipAccess && storyEntry("vipAccess")) return "vipAccess";
  if (level === 4 && state.activeTab === "chat") {
    if (state.events.playIntro && storyEntry("vipIntro")) return "vipIntro";
    if (state.achievements.vipLoss && storyEntry("vipEnding")) return "vipEnding";
  }
  if (state.events.playIntro) {
    if (level === 2 && storyEntry("secondIntro")) return "secondIntro";
    if (level === 3 && !state.gamesUnlocked) {
      if (storyEntry("thirdFinal")) return "thirdFinal";
      if (state.events.creditsReturned && storyEntry("thirdAfterCredits")) return "thirdAfterCredits";
    }
  }
  if (state.storyComplete || !state.gamesUnlocked || !giftNumber()) return;
  if (level === 1 && state.events.firstEnding) return "firstEnding";
  if (level === 2) return "secondEnding";
}

function storyEntry(scene) {
  return LEVEL_STORY[scene]?.[state.events[scene]?.cursor ?? 0];
}

function localized(entry) {
  return (personalization.gender === "female" && entry.femaleText) || entry.text;
}

export function storyInProgress() {
  return Boolean(storyScene());
}

export function storyChoices() {
  return storyEntry(storyScene())?.choices?.map(localized) ?? [];
}

export function pendingStoryNumber() {
  return !state.numberSent && storyEntry(storyScene())?.action === "sendNumber" ? giftNumber() : "";
}

export function sendStoryNumber() {
  const number = pendingStoryNumber();
  if (!number || state.activeTab !== "chat" || state.replyAt !== null || state.nextPhraseAt !== null) return false;
  const scene = storyScene();
  const previous = state.events[scene] && { ...state.events[scene] };
  state.numberSent = true;
  addIncoming(scene, "user", number);
  advanceScene(scene, Date.now());
  if (save()) return true;
  state.incoming.pop();
  state.numberSent = false;
  if (previous) state.events[scene] = previous;
  else delete state.events[scene];
  return false;
}

export function storySupportIsTyping() {
  const scene = storyScene();
  return supportTypingEntry(storyEntry(scene)) && state.events[scene]?.nextAt != null;
}

export function storyIsAdvancing() {
  const entry = storyEntry(storyScene());
  return Boolean(entry && !entry.choices && entry.action !== "sendNumber");
}

export function supportReplyDelay() {
  return state.global.current === 2 ? CONFIG.chat.SECOND_LEVEL_TYPING_DELAY_MS : CONFIG.chat.CHAT_TYPING_DELAY_MS;
}

function supportTypingEntry(entry) {
  return entry?.type === "bot" || entry?.typing === true;
}

function advanceScene(scene, now) {
  const progress = state.events[scene] ??= { cursor: 0 };
  if (state.global.current === 2) progress.revision = SECOND_LEVEL_STORY_REVISION;
  progress.cursor++;
  const next = storyEntry(scene);
  const delay = supportTypingEntry(next) ? supportReplyDelay() : CONFIG.chat.SERIES_LINE_MS;
  progress.nextAt = next && !next.choices ? now + (next.delay ?? delay) : null;
}

export function chooseStoryReply(index) {
  const scene = storyScene();
  const choice = storyEntry(scene)?.choices?.[index];
  if (!choice || state.replyAt !== null || state.nextPhraseAt !== null) return false;
  addIncoming(scene, "user", localized(choice));
  advanceScene(scene, Date.now());
  save();
  return true;
}

function tickStory(now) {
  const scene = storyScene();
  const entry = storyEntry(scene);
  if (!entry || entry.choices || entry.action === "sendNumber" || (state.events[scene]?.nextAt ?? 0) > now ||
      state.replyAt !== null || state.nextPhraseAt !== null) return false;
  if (entry.action === "openCredits") {
    advanceScene(scene, now);
    openCredits(false);
    return true;
  }
  let text = localized(entry);
  if (entry.action === "archivePassword") {
    const password = issueArchivePassword(state);
    text = text ? text.replace("[ПАРОЛЬ]", password) : "Пароль от архива с подарком: " + password + ".";
  } else if (entry.action === "unlockGames") {
    state.gamesUnlocked = true;
  } else if (entry.action === "completeArchive") {
    state.storyComplete = true;
    recordEvent("story");
  } else if (entry.action === "finalPassword") {
    text += CONFIG.story.FINAL_PASSWORD;
    state.global.finished = true;
    recordEvent("finalPassword");
  }
  addIncoming(scene, entry.type, text, entry.name);
  advanceScene(scene, now);
  save();
  return true;
}

function syncNotificationState() {
  if (lastState !== state) {
    sounds.clear();
    announced.clear();
    for (const [id, hint] of Object.entries(state.hints)) if (hint.index > (id === "finale" ? 0 : 1)) announced.add(id);
    lastState = state;
  }
}

export function recordValeraAdClose() {
  const defense = state.slot.adDefense;
  if (!defense?.active || state.activeTab !== "slot") return;
  defense.closedWindows = (defense.closedWindows ?? 0) + 1;
  if (defense.closedWindows >= CONFIG.valeraAds.CHAT_HINT_CLOSES &&
      !state.incoming.some(entry => entry.type === SCRITCHY_AD.type)) {
    syncNotificationState();
    addIncoming(SCRITCHY_AD.type, SCRITCHY_AD.type, SCRITCHY_AD.text);
  }
  save();
}

export function announceWheelMathAd() {
  if (state.global.current !== 2 || state.spinCount < CONFIG.wheel.MATH_AD_SPINS || state.items.owned.compass || state.events.wheelMathAd) return;
  syncNotificationState();
  state.events.wheelMathAd = true;
  addIncoming(MATH_AD.type, MATH_AD.type, MATH_AD.text);
}

export function announceRobotCheckHint(number) {
  syncNotificationState();
  addIncoming("robot-check-" + number, "guest", ROBOT_CHECK.HINTS[number], CHAT_SERIES.slot[0]);
}

function sendBoxHint() {
  if (state.global.current !== 2 || state.boxes.attempts < 20 || state.items.unlocked.timeMachine ||
      state.items.owned.timeMachine || storyInProgress() || state.replyAt !== null || state.nextPhraseAt !== null) return false;
  const armor = state.slot.armored;
  if (armor?.hits >= 3) return false;
  const id = armor ? "boxesTryArmor" : "boxesVisitValera";
  if (state.events[id]) return false;
  state.events[id] = true;
  addIncoming(id, "bot", LEVEL_BOXES.hints[id]);
  save();
  return true;
}

export function tickChatEvents(renderChat, elapsed) {
  if (!state.agreement.accepted || !$("startup-loader").hidden || $("usb-dialog").classList.contains?.("archive-expanding") || document.hidden) return;
  syncNotificationState();
  const gamesWereUnlocked = state.gamesUnlocked;
  const storyUpdated = tickStory(Date.now());
  const hintSent = !storyUpdated && sendBoxHint();
  if (state.gamesUnlocked !== gamesWereUnlocked) renderScreen();
  else if ((storyUpdated || hintSent) && state.activeTab === "chat") {
    renderChat();
    renderAchievementUI(false);
  }
  if (state.global.current > 1 || storyInProgress()) {
    flushChatSounds();
    return;
  }
  const firstRecovery = state.recoveryCards[0];
  const recoveryCard = state.gamesUnlocked && state.cardActivated && !state.hints.recoveryCard?.done &&
    firstRecovery && !firstRecovery.redeemed && !firstRecovery.found && !firstRecovery.pinSeen && firstRecovery;
  const storyClock = !state.hints.finale && finaleHintNeeded();
  if (recoveryCard) recoveryCard.hintActiveMs = (recoveryCard.hintActiveMs ?? 0) + elapsed;
  if (storyClock) state.postStoryMs += elapsed;
  const now = Date.now();
  const active = Object.keys(CHAT_SERIES).find(id => state.hints[id] && !state.hints[id].done) ??
    Object.keys(CHAT_SERIES).find(id => !state.hints[id]?.done && canSend(id, recoveryCard));
  if (active && !canSend(active, recoveryCard)) state.hints[active].done = true;
  else if (active && state.replyAt === null && state.nextPhraseAt === null) {
    const hint = state.hints[active] ??= { index: 0, nextAt: now, done: false };
    if (now >= hint.nextAt) {
      const lines = seriesLines(active);
      const [type, text, name] = lines[hint.index++];
      hint.nextAt = now + CONFIG.chat.SERIES_LINE_MS;
      hint.done = hint.index === lines.length;
      addIncoming(active, type, text, name);
      if (state.activeTab === "chat") renderChat();
    }
  }
  flushChatSounds();
  if (active || (elapsed && (recoveryCard || storyClock))) save();
}

export function initChatEvents(renderChat) {
  function clock() {
    const now = performance.now();
    const elapsed = previousTick === undefined ? 0 : now - previousTick;
    previousTick = document.hidden ? undefined : now;
    tickChatEvents(renderChat, elapsed);
  }
  document.addEventListener("visibilitychange", () => { previousTick = undefined; });
  const timer = setInterval(clock, CONFIG.chat.ACTIVE_TICK_MS);
  timer.unref?.();
}
