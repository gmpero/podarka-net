import { CONFIG } from "../game.config.js";
import { state } from "./state.js";
import { isVictoryActive } from "./rules.js";

const stakes = [
  { id: "min", label: String(CONFIG.economy.MIN_STAKE), amount: () => CONFIG.economy.MIN_STAKE },
  { id: "mid", label: String(CONFIG.economy.MID_STAKE), amount: () => CONFIG.economy.MID_STAKE },
  { id: "all", label: "Всё", amount: () => state.balance }
];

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
  else state.balance -= cost;
  state.global.playStatistics.spent += cost;
  return true;
}

const validCoins = amount => Number.isSafeInteger(amount) && amount >= 0;

function credit(coins) {
  if (!validCoins(coins)) return 0;
  const added = Math.max(0, Math.min(coins, CONFIG.economy.MAX_BALANCE - state.balance));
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

export { forfeitBalance, stakes, minimumCost, canPlay, debit, credit, winPayout };
