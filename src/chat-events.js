import { gameEffectRunning } from "./game-activity.js";
import { CONFIG } from "../game.config.js";
import { CHAT_SERIES } from "./content/chat.js";
import { SCRITCHY_AD } from "./content/valera-ads.js";
import { ROBOT_CHECK } from "./content/robot-check.js";
import { $ } from "./dom.js";
import { state, save } from "./state.js";
import { playEffect } from "./audio.js";
import { isVictoryActive } from "./rules.js";
import { personalization } from "./personalization.js";
import { FEMALE_GUEST_LINES } from "./content/chat.js";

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
  return state.storyComplete && !(state.hints.dossier?.index >= 2 || state.hints.jackpot?.index >= 2) &&
    ["cards", "support", "games", "hammer", "slot", "jackpot"].some(key => !state.achievements[key]);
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
  if (id !== "finale") messages.unshift(["system", "К чату подключился " + name]);
  return [...messages, ["system", name + " забанен"], ["bot", reply, "admin"]];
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
  if (state.activeTab !== "chat" && type !== "system") {
    state.unread++;
    if (!announced.has(id)) {
      announced.add(id);
      sounds.add(id);
    }
    renderChatBadge();
  }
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

export function announceRobotCheckHint(number) {
  syncNotificationState();
  addIncoming("robot-check-" + number, "guest", ROBOT_CHECK.HINTS[number], CHAT_SERIES.slot[0]);
}

export function tickChatEvents(renderChat, elapsed) {
  if (!state.agreement.accepted || !$("startup-loader").hidden || document.hidden) return;
  syncNotificationState();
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
