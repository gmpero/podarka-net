import { VALERA_MILESTONES, VALERA_WIN } from "./content/games.js";
import { CONFIG } from "../game.config.js";
import { CONTENT, GAME_IDS } from "./content.js";
import { pick } from "./random.js";
import { state } from "./state.js";

function giftNumber() {
  return GAME_IDS.every(id => id in state.digits)
    ? GAME_IDS.map(id => state.digits[id]).join("")
    : null;
}

function specialResultLine(id, attempt) {
  const target = id === "slot" ? CONFIG.slot.PRIZE_SPINS : state.prizeAttempts[id];
  const done = id in state.digits;
  const reminder = done && (attempt === target + 1 || attempt % CONFIG.progression.REMINDER_EVERY === 0);
  if (id === "slot") {
    if (!done && attempt === target - 1) return VALERA_MILESTONES.at(-2);
    const index = CONFIG.slot.MILESTONES.indexOf(attempt);
    if (index >= 0 && index < VALERA_MILESTONES.length - 2 &&
      (![0, 2].includes(index) || (!state.hammer.earned && !done)) && (index < 6 || (!done && attempt < target))) return VALERA_MILESTONES[index];
    return reminder ? CONTENT.POST_PRIZE_LINE : null;
  }
  return CONTENT.MILESTONE_LINES[id][attempt] ?? (reminder ? CONTENT.POST_PRIZE_LINE : null);
}

function awardDigit(id) {
  state.digits[id] ??= state.giftDigits[id];
  return `Цифра №${GAME_IDS.indexOf(id) + 1}: ${state.digits[id]}.`;
}

function challengeResultLine(id, outcome, attempt, payout = 0) {
  const lines = CONTENT.RESULT_LINES[id][outcome === "real" ? "win" : outcome];
  const variations = id === "slot" && (outcome === "win" || outcome === "real") ? [...lines, ...VALERA_WIN] : lines;
  const line = (id === "slot" && outcome === "jackpot" ? VALERA_MILESTONES.at(-1) : specialResultLine(id, attempt)) ?? pick(variations);
  if (outcome === "jackpot") return `${awardDigit(id)} ${line}`;
  if (outcome === "real") return `НАСТОЯЩИЙ ДЖЕКПОТ! +${payout} монет. ${line}`;
  if (payout > 0) return `Выигрыш: +${payout} монет. ${line}`;
  if (outcome === "lose") return `Без выигрыша. ${line}`;
  return line;
}

function takeNearMiss(game, attempt, outcome) {
  if (outcome !== "lose") return false;
  state.nearMissAt ??= {};
  const due = state.nearMissAt[game] ?? CONFIG.progression.NEAR_MISS_FIRST;
  if (attempt < due) return false;
  state.nearMissAt[game] = attempt + pick(CONFIG.progression.NEAR_MISS_INTERVALS);
  return true;
}

export { giftNumber, specialResultLine, awardDigit, challengeResultLine, takeNearMiss };
