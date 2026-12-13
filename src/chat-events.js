import { gameEffectRunning } from "./game-activity.js";
import { CONFIG } from "../game.config.js";
import { CHAT_SERIES, CHAT_TEXT } from "./content/chat.js";
import { $ } from "./dom.js";
import { state, save } from "./state.js";
import { playEffect } from "./audio.js";
import { isVictoryActive } from "./rules.js";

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

function achievementHintNeeded(id) {
  return id === "jackpot" ? !state.achievements.jackpot : ["cards", "support", "games", "hammer", "slot"].some(key => !state.achievements[key]);
}

function canSend(id) {
  if (id === "card") {
    const lookingForCard = !state.cardFound && !state.pinSeen && !state.welcomeHintUsed;
    return state.gamesUnlocked && !state.cardActivated && (lookingForCard || Boolean(state.hints.card)) &&
      state.activeCardMs >= CONFIG.chat.CARD_HINT_ACTIVE_MS;
  }
  if (id === "slot") return state.slot.attempts - Number(Boolean(state.slot.round?.endAt)) >= CONFIG.slot.HINT_SPINS && !state.hammer.earned && !("slot" in state.digits);
  if (!state.storyComplete) return false;
  const due = CONFIG.chat.POST_STORY_HINT_MS * (id === "jackpot" ? 2 : 1);
  return achievementHintNeeded(id) && state.postStoryMs >= due;
}

function seriesLines(id) {
  const [name, lines, reply] = CHAT_SERIES[id];
  return [[
    "system", "К чату подключился " + name
  ], ...lines.map(line => ["guest", line, name]), ["system", name + " забанен"], ["bot", reply, "admin"]];
}

function flushChatSounds() {
  if (state.pendingSpin || state.slot.round?.endAt || isVictoryActive(state) || gameEffectRunning(state.activeTab) || document.hidden) return;
  const id = sounds.values().next().value;
  if (!id) return;
  sounds.delete(id);
  if (state.activeTab !== "chat") playEffect("message");
}

function addIncoming(renderChat, id, type, text, name) {
  state.incoming.push({ type, text, name, chatStep: state.chatStep, order: state.support.messages.length });
  if (state.activeTab === "chat") renderChat();
  else if (type !== "system") {
    state.unread++;
    if (!announced.has(id)) {
      announced.add(id);
      sounds.add(id);
    }
    renderChatBadge();
  }
}

export function tickChatEvents(renderChat, elapsed) {
  if (!state.agreement.accepted || !$("startup-loader").hidden || document.hidden) return;
  if (lastState !== state) {
    sounds.clear();
    announced.clear();
    for (const [id, hint] of Object.entries(state.hints)) if (hint.index > 1) announced.add(id);
    lastState = state;
  }
  const cardClock = state.gamesUnlocked && !state.cardActivated && !state.hints.card?.done &&
    !state.cardFound && !state.pinSeen && !state.welcomeHintUsed;
  const recoveryCard = state.gamesUnlocked && state.balance === 0 &&
    state.recoveryCards.find(card => !card.redeemed && !card.found && !card.pinSeen && !card.hintHandled);
  const storyClock = state.storyComplete && ["dossier", "jackpot"].some(id => !state.hints[id]?.done && achievementHintNeeded(id));
  if (cardClock) state.activeCardMs += elapsed;
  if (recoveryCard) recoveryCard.hintActiveMs = (recoveryCard.hintActiveMs ?? 0) + elapsed;
  if (storyClock) state.postStoryMs += elapsed;
  const now = Date.now();
  const active = Object.keys(CHAT_SERIES).find(id => state.hints[id] && !state.hints[id].done) ??
    Object.keys(CHAT_SERIES).find(id => !state.hints[id]?.done && canSend(id));
  if (active && !canSend(active)) state.hints[active].done = true;
  else if (active && state.replyAt === null && state.nextPhraseAt === null) {
    const hint = state.hints[active] ??= { index: 0, nextAt: now, done: false };
    if (now >= hint.nextAt) {
      const lines = seriesLines(active);
      const [type, text, name] = lines[hint.index++];
      hint.nextAt = now + CONFIG.chat.SERIES_LINE_MS;
      hint.done = hint.index === lines.length;
      addIncoming(renderChat, active, type, text, name);
    }
  }
  const recoveryHintReady = recoveryCard && recoveryCard.hintActiveMs >= CONFIG.chat.CARD_HINT_ACTIVE_MS &&
    !active && state.replyAt === null && state.nextPhraseAt === null;
  if (recoveryHintReady) {
    recoveryCard.hintHandled = true;
    addIncoming(renderChat, `recovery-${state.recoveryCards.indexOf(recoveryCard)}`, "guest",
      CHAT_TEXT.RECOVERY_REMINDER, CHAT_TEXT.RECOVERY_REMINDER_SPEAKER);
  }
  flushChatSounds();
  if (active || recoveryHintReady || (elapsed && (cardClock || recoveryCard || storyClock))) save();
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
