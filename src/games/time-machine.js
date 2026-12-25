import { CONFIG } from "../settings.js";
import { SLOT_SYMBOLS } from "../content/games.js";
import { ITEMS } from "../content/items.js";
import { TIME_MACHINE_LINES } from "../content/armored-valera.js";
import { $, button } from "../dom.js";
import { replacePayout, winPayout } from "../economy.js";
import { recordRoundStatistics } from "../play-statistics.js";
import { setSymbolIcon, symbolIcon, symbolName } from "../game-ui.js";
import { markAnimation } from "../game-activity.js";
import { hasItem } from "../items.js";
import { renderScreen } from "../navigation-hooks.js";
import { awardDigit } from "../progression.js";
import { randomInt } from "../random.js";
import { activeRoundGame, isArmoredSlot } from "../rules.js";
import { state, save } from "../state.js";
import { celebrateJackpot } from "../victory.js";
import { isFreePlay, isVip } from "../game-variants.js";
import { rescheduleCycleJackpot } from "../cycle-rules.js";
import { VIP_CHAT } from "../content/vip.js";
import { recordEvent } from "../achievements.js";

const REEL_STRIP = ["jackpot", ...Object.keys(SLOT_SYMBOLS)];
let rewindTimer;
let greetingState;

export function armoredNearMiss(attempt) {
  const interval = CONFIG.slot.ARMORED_NEAR_MISS_INTERVAL;
  state.slot.armoredNearMissAt ??= attempt - 1 + randomInt(interval);
  if (attempt < state.slot.armoredNearMissAt) return null;
  state.slot.armoredNearMissAt = attempt + randomInt(interval);
  const symbols = ["jackpot", "jackpot", "jackpot"];
  symbols[randomInt([0, symbols.length - 1])] = REEL_STRIP[1];
  return symbols;
}

function available(round) {
  const defense = state.slot.adDefense;
  if (!isArmoredSlot(state) && (defense?.active || defense?.installed)) return false;
  if (isArmoredSlot(state) && state.slot.armored?.nextAt != null) return false;
  return state.activeTab === "slot" && hasItem(state, "timeMachine") &&
    !(isFreePlay(state) && ["real", "jackpot"].includes(round?.outcome)) &&
    round?.symbols?.length === 3 && !round.rewindUsed && !round.rewind && !state.items.pending && !activeRoundGame(state);
}

export function toggleTimeMachine() {
  const round = state.slot.round;
  if (!available(round)) return false;
  round.rewindSelecting = !round.rewindSelecting;
  if (state.slot.armored) state.slot.armored.lastHitLine = null;
  greetingState = undefined;
  save();
  renderScreen();
  if (round.rewindSelecting) $("challenge-play").querySelector(".rewind-choice")?.focus({ preventScroll: true });
  return true;
}

export function rewindReel(index) {
  const round = state.slot.round;
  if (!Number.isInteger(index) || index < 0 || index > 2 || !available(round) || !round.rewindSelecting) return false;
  const position = REEL_STRIP.indexOf(round.symbols[index]);
  if (position < 0) return false;
  const duration = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : CONFIG.slot.REWIND_MS;
  const first = !state.slot.timeMachineUsed;
  state.slot.timeMachineUsed = true;
  round.rewindSelecting = false;
  round.rewindUsed = true;
  const symbol = isVip(state) ? "jackpot" : REEL_STRIP[(position + REEL_STRIP.length - 1) % REEL_STRIP.length];
  round.rewind = { index, symbol, endAt: Date.now() + duration, first };
  save();
  if (duration) {
    markAnimation(duration);
    renderScreen();
  }
  resumeRewind();
  return true;
}

function settleRewind(round) {
  const { index, symbol } = round.rewind;
  if (isVip(state)) {
    round.symbols[index] = symbol;
    delete round.rewind;
    round.result = VIP_CHAT.rewind;
    save();
    renderScreen();
    return;
  }
  const previous = round.paid ?? round.statisticsPaid ?? (["win", "real"].includes(round.outcome) ? winPayout(round.amount, round.outcome) : 0);
  round.symbols[index] = symbol;
  const matching = round.symbols.every(value => value === symbol);
  const jackpot = matching && symbol === "jackpot";
  if (jackpot && isFreePlay(state)) rescheduleCycleJackpot(state, "slot", state.slot.attempts);
  const story = jackpot && !("slot" in state.digits);
  const win = matching && symbol !== "bomb" && !jackpot;
  const payout = story || jackpot && isFreePlay(state) ? winPayout(round.amount, "real") : jackpot ? round.amount : win ? winPayout(round.amount) : 0;
  const before = state.balance;
  replacePayout(previous, payout);
  const recorded = round.statisticsPaid;
  const statistics = state.global.playStatistics;
  if (recorded !== undefined) recordRoundStatistics(statistics, round.statisticsOutcome ?? round.outcome, recorded, -1);
  round.paid = payout;
  round.outcome = story ? "jackpot" : jackpot ? "real" : win ? "win" : "lose";
  round.statisticsPaid = payout > round.amount
    ? Math.max(0, Math.min(payout, (recorded ?? 0) + state.balance - before)) : 0;
  round.statisticsOutcome = jackpot && payout === round.amount ? "jackpotReturn" : round.outcome;
  recordRoundStatistics(statistics, round.statisticsOutcome, round.statisticsPaid);
  delete round.rewind;
  if (story) round.result = `Валера: ${TIME_MACHINE_LINES.story} ${awardDigit("slot")} +${payout} монет.`;
  else if (jackpot) round.result = `Валера: ${TIME_MACHINE_LINES.repeat} Ставка возвращена.`;
  else if (win) round.result = `Выигрыш после перемотки: ${payout} монет.`;
  else round.result = "Валера: " + TIME_MACHINE_LINES.wrong;
  if (story) celebrateJackpot("slot");
  else if (jackpot) celebrateJackpot("slot", "real", payout);
  recordEvent(jackpot ? "timeParadox" : "balance");
  save();
  renderScreen();
}

export function cancelRewind() {
  clearTimeout(rewindTimer);
}

export function resumeRewind() {
  cancelRewind();
  const round = state.slot.round;
  if (!round?.rewind) return;
  const remaining = round.rewind.endAt - Date.now();
  if (remaining <= 0) settleRewind(round);
  else rewindTimer = setTimeout(() => {
    if (state.slot.round === round && round.rewind) resumeRewind();
  }, remaining);
}

export function timeMachineControl(round, previous) {
  if (!hasItem(state, "timeMachine")) return null;
  const control = previous ?? button("", "context-item time-machine-control", toggleTimeMachine);
  if (!previous) {
    const item = ITEMS.timeMachine;
    control.setAttribute("aria-label", item.name);
    const image = new Image();
    image.src = item.image;
    image.alt = "";
    control.append(image);
  }
  control.setAttribute("aria-pressed", String(Boolean(round?.rewindSelecting)));
  control.disabled = !available(round);
  return control;
}

export function timeMachineLine(round, introPending) {
  if (!hasItem(state, "timeMachine") || introPending) return "";
  if (round?.rewind) return round.rewind.first ? "Валера: " + TIME_MACHINE_LINES.first : TIME_MACHINE_LINES.rewinding;
  if (round?.rewindSelecting) return TIME_MACHINE_LINES.select;
  if (!isArmoredSlot(state) || isFreePlay(state) || isVip(state) || !$("startup-loader").hidden || round?.endAt) return "";
  if (!state.slot.timeMachineGreeted) {
    state.slot.timeMachineGreeted = true;
    greetingState = state.slot;
    save();
  }
  return greetingState === state.slot ? "Валера: " + TIME_MACHINE_LINES.greeting : "";
}

export function clearTimeMachineGreeting() {
  greetingState = undefined;
}

export function renderTimeMachineReel(round, symbol, index, previous) {
  const choosing = round?.rewindSelecting && available(round);
  const mode = choosing ? round : round?.rewind?.index === index ? round.rewind : undefined;
  if (previous?.mode === mode && previous?.symbol === symbol) return previous;
  if (choosing) {
    const choice = button("", "rewind-choice", () => {
      if (state.slot.round === round) rewindReel(index);
    });
    choice.setAttribute("aria-label", `Перемотать барабан ${index + 1}: ${symbolName(symbol)}`);
    choice.append(symbolIcon(symbol));
    return { node: choice, mode, symbol };
  }
  if (!mode) {
    const node = previous && !previous.mode ? setSymbolIcon(previous.node, symbol) : symbolIcon(symbol);
    return { node, mode, symbol };
  }
  const reel = document.createElement("span");
  reel.className = "rewinding-reel";
  const strip = document.createElement("span");
  strip.className = "rewinding-strip";
  const elapsed = Math.max(0, CONFIG.slot.REWIND_MS - (round.rewind.endAt - Date.now()));
  strip.style.setProperty("--rewind-duration", CONFIG.slot.REWIND_MS + "ms");
  strip.style.setProperty("--rewind-offset", -elapsed + "ms");
  strip.append(symbolIcon(round.rewind.symbol), symbolIcon(symbol));
  reel.append(strip);
  return { node: reel, mode, symbol };
}
