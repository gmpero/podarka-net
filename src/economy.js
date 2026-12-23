import { CONFIG } from "../game.config.js";
import { balanceLimit } from "./levels.js";
import { state } from "./state.js";
import { isVictoryActive } from "./rules.js";

export function selectedStake(owner) {
  const { MIN_STAKE: min, STAKE_STEP: step } = CONFIG.economy;
  const limit = Math.max(min, min + Math.floor((state.balance - min) / step) * step);
  const preferred = Number.isSafeInteger(owner.stakeAmount) ? owner.stakeAmount : min;
  const regular = Math.min(limit, min + Math.floor((Math.max(min, preferred) - min) / step) * step);
  const all = owner.stake === "all" && state.balance >= min;
  return { id: all ? "all" : regular === min ? "min" : "mid", amount: all ? state.balance : regular, regular, limit };
}

export function changeStake(owner, action) {
  const { MIN_STAKE: min, STAKE_STEP: step } = CONFIG.economy;
  const { id, amount, regular, limit } = selectedStake(owner);
  if (!canPlay(amount)) return false;
  if (action === "all") {
    owner.stake = id === "all" ? (regular === min ? "min" : "mid") : "all";
    if (id !== "all") owner.stakeAmount = regular;
    return true;
  }
  if (action !== 1 && action !== -1) return false;
  const next = min + (Math.ceil((amount - min) / step) + action) * step;
  if (next < min || next > limit) return false;
  owner.stakeAmount = next;
  owner.stake = next === min ? "min" : "mid";
  return true;
}

function minimumCost(id) {
  if (id === "boxes") return CONFIG.boxes.BOX_COST;
  if (id === "scratch") return CONFIG.scratch.SCRATCH_COST;
  return CONFIG.economy.MIN_STAKE;
}

function canPlay(cost) {
  return state.gamesUnlocked && state.cardActivated && Number.isSafeInteger(cost) && cost > 0 && cost <= state.balance &&
    !isVictoryActive(state) && !state.items?.pending && !state.pendingSpin && !state.slot.round?.endAt && !state.slot.round?.rewind;
}

function debit(cost) {
  if (!canPlay(cost)) return false;
  if (state.balance === cost) forfeitBalance();
  else {
    state.balance -= cost;
    if (state.balance < CONFIG.economy.MIN_STAKE) state.support.requestedAtZero = false;
  }
  state.global.playStatistics.spent += cost;
  return true;
}

const validCoins = amount => Number.isSafeInteger(amount) && amount >= 0;

function credit(coins) {
  if (!validCoins(coins)) return 0;
  const added = Math.max(0, Math.min(coins, balanceLimit(state.global.current) - state.balance));
  state.balance += added;
  return added;
}

export function creditGameWin(coins) {
  const paid = credit(coins);
  state.global.playStatistics.paid += paid;
  return paid;
}

export function replacePayout(previous, next) {
  if (!validCoins(previous) || !validCoins(next)) return;
  if (next >= previous) credit(next - previous);
  else if (previous - next >= state.balance) forfeitBalance();
  else state.balance -= previous - next;
}

function winPayout(amount, outcome = "win") {
  const multiplier = outcome === "real" ? CONFIG.progression.REAL_JACKPOT_MULTIPLIER : CONFIG.economy.WIN_MULTIPLIER;
  return Math.floor(amount * multiplier);
}

function forfeitBalance() {
  if (state.balance > 0) state.support.requestedAtZero = false;
  state.balance = 0;
}

export { forfeitBalance, minimumCost, canPlay, debit, credit, winPayout };
