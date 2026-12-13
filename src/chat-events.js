import { gameEffectRunning } from "./game-activity.js";
import { CONFIG } from "../game.config.js";
import { CHAT_SERIES } from "./content/chat.js";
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
  if (id === "card") return state.gamesUnlocked && !state.cardActivated && state.activeCardMs >= CONFIG.chat.CARD_HINT_ACTIVE_MS;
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

export function tickChatEvents(renderChat, elapsed) {
  if (!state.agreement.accepted || !$("startup-loader").hidden || document.hidden) return;
  if (lastState !== state) {
    sounds.clear();
    announced.clear();
    for (const [id, hint] of Object.entries(state.hints)) if (hint.index > 1) announced.add(id);
    lastState = state;
  }
  const cardClock = state.gamesUnlocked && !state.cardActivated && !state.hints.card?.done;
  const storyClock = state.storyComplete && ["dossier", "jackpot"].some(id => !state.hints[id]?.done && achievementHintNeeded(id));
  if (cardClock) state.activeCardMs += elapsed;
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
      state.incoming.push({ type, text, name, chatStep: state.chatStep, order: state.support.messages.length });
      hint.nextAt = now + CONFIG.chat.SERIES_LINE_MS;
      hint.done = hint.index === lines.length;
      if (state.activeTab === "chat") renderChat();
      else if (type !== "system") {
        state.unread++;
        if (!announced.has(active)) {
          announced.add(active);
          sounds.add(active);
        }
        renderChatBadge();
      }
    }
  }
  flushChatSounds();
  if (active || (elapsed && (cardClock || storyClock))) save();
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
