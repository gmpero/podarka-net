import { CONFIG } from "../game.config.js";
import { isFreePlay, usesLevelTwo } from "./game-variants.js";

function wheelOutcome(state, spinNumber, stakeId, random = Math.random) {
  if (isPrizeAttempt(state, "wheel", spinNumber)) return stakeId === "all" ? "jackpot" : "lose";

  if (realJackpot(state, random)) return "real";
  if ("wheel" in state.digits) return postPrizeWin(random) ? "win" : "lose";
  const roll = random();
  if (stakeId === "min" && roll < CONFIG.wheel.BONUS_CHANCE_MIN) return "bonus";
  const chance = { min: CONFIG.wheel.WIN_CHANCE_MIN, mid: CONFIG.wheel.WIN_CHANCE_MID, all: CONFIG.wheel.WIN_CHANCE_ALL }[stakeId];
  return roll < chance ? "win" : "lose";
}

function isPrizeAttempt(state, id, attempt) {
  const armored = isArmoredSlot(state);
  if (id === "slot") return !armored && !(id in state.digits) && attempt >= CONFIG.slot.PRIZE_SPINS;
  const target = id === "boxes" ? state.boxes.digitAt ?? (isFreePlay(state) ? state.prizeAttempts.boxes : Infinity)
    : state.prizeAttempts[id];
  return !(id in state.digits) && attempt >= target;
}

export function isArmoredSlot(state) {
  return usesLevelTwo(state, "slot");
}
function postPrizeWin(random = Math.random) {
  return random() < CONFIG.progression.POST_PRIZE_WIN_CHANCE;
}

function slotOutcome(state, attempt, stakeId, random = Math.random) {
  const chance = "slot" in state.digits ? CONFIG.progression.POST_PRIZE_WIN_CHANCE
    : { min: CONFIG.slot.SLOT_WIN_CHANCE_MIN, mid: CONFIG.slot.WIN_CHANCE_MID, all: CONFIG.slot.WIN_CHANCE_ALL }[stakeId];
  if (isPrizeAttempt(state, "slot", attempt)) return "jackpot";
  if (realJackpot(state, random)) return "real";
  return random() < chance ? "win" : "lose";
}

function isVictoryActive(state, now = Date.now()) {
  return Boolean(state.victory?.game) && state.victory.until > now;
}

function activeRoundGame(state) {
  if (state.pendingSpin) return "wheel";
  if (state.slot.round?.endAt || state.slot.round?.rewind) return "slot";
  if (isVictoryActive(state)) return state.victory.game;
  if (state.scratch.round && !state.scratch.round.result) return "scratch";
  if (state.boxes.round?.choosing || state.boxes.round?.openingUntil > Date.now()) return "boxes";
  return null;
}

function realJackpot(state, random = Math.random) {
  return state.storyComplete && random() < CONFIG.progression.REAL_JACKPOT_CHANCE;
}

export { realJackpot, wheelOutcome, slotOutcome, isPrizeAttempt, postPrizeWin, isVictoryActive, activeRoundGame };
