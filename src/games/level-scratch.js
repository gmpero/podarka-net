import { CONFIG } from "../settings.js";
import { LEVEL_SCRATCH } from "../content/level-scratch.js";
import { recordEvent } from "../achievements.js";
import { creditGameWin, debit, winPayout } from "../economy.js";
import { recordRoundStatistics } from "../play-statistics.js";
import { markAnimation, setScratching } from "../game-activity.js";
import { findItem } from "../items.js";
import { refreshChallenge, renderScreen } from "../navigation-hooks.js";
import { randomInt } from "../random.js";
import { settleResult } from "../results.js";
import { usesLevelTwo } from "../game-variants.js";
import { activeRoundGame } from "../rules.js";
import { playEffect, stopScratchSound } from "../audio.js";
import { state, save } from "../state.js";
import { levelScratchCanClaim, newLevelScratchCard } from "./level-scratch-card.js";

export function buyLevelScratch() {
  const scratch = state.scratch;
  if (!usesLevelTwo(state, "scratch") || state.activeTab !== "scratch" || activeRoundGame(state) ||
      !debit(CONFIG.scratch.SCRATCH_COST)) return false;
  scratch.round = newLevelScratchCard(state, ++scratch.attempts);
  save();
  refreshChallenge("scratch");
  return true;
}

function finishCard(round, outcome, text) {
  const scratch = state.scratch;
  round.settledOutcome = outcome;
  round.result = text;
  if (outcome === "lose") {
    recordRoundStatistics(state.global.playStatistics, outcome);
    scratch.level2Losses = (scratch.level2Losses ?? 0) + 1;
    if (round.outcome === "jackpot" && !("scratch" in state.digits)) {
      scratch.level2PrizeAt = scratch.attempts + randomInt(CONFIG.scratch.LEVEL2_RETRY_RANGE);
    }
  } else scratch.level2Losses = 0;
  recordEvent("attempt", "scratch");
  save();
  stopScratchSound();
  setScratching(false);
  if (state.items.pending) renderScreen();
  else refreshChallenge("scratch");
}

export function discardLevelScratch(round) {
  if (round !== state.scratch.round || round?.mode !== "level2" || round.result) return false;
  finishCard(round, "lose", LEVEL_SCRATCH.discarded);
  return true;
}

export function claimLevelScratch(round) {
  if (round !== state.scratch.round || !levelScratchCanClaim(round)) return false;
  let payout;
  if (round.outcome === "jackpot") {
    payout = winPayout(round.amount, "real");
    const paid = settleResult("scratch", "jackpot", round.amount);
    creditGameWin(payout - paid);
    delete state.scratch.level2PrizeAt;
  } else payout = settleResult("scratch", round.outcome, round.amount);
  const digit = round.outcome === "jackpot" ? ` Цифра подарка: ${state.digits.scratch}.` : "";
  finishCard(round, round.outcome, `${LEVEL_SCRATCH.claimed} +${payout} монет.${digit}`);
  return true;
}

export function revealLevelScratch(round, index, claimWasReady) {
  const symbol = round.symbols[index];
  if (symbol === "bomb") {
    const scratch = state.scratch;
    scratch.level2Bombs = (scratch.level2Bombs ?? 0) + 1;
    let text = scratch.level2Bombs === 1 ? LEVEL_SCRATCH.firstBomb : LEVEL_SCRATCH.bomb;
    if (claimWasReady) {
      scratch.level2LostPrizes = (scratch.level2LostPrizes ?? 0) + 1;
      text = scratch.level2LostPrizes === 1 ? LEVEL_SCRATCH.lostPrize : LEVEL_SCRATCH.lostAgain;
    } else if (scratch.level2Bombs > 1 && (scratch.level2Losses ?? 0) >= 3) text = LEVEL_SCRATCH.streak;
    round.bombIndex = index;
    round.blastUntil = Date.now() + 320;
    markAnimation(320);
    playEffect("robot-bomb");
    finishCard(round, "lose", text);
  } else if (symbol === "compass" && round.revealed.filter(cell => round.symbols[cell] === "compass").length >= CONFIG.scratch.MATCHES) {
    findItem(state, "compass");
    finishCard(round, "compass", LEVEL_SCRATCH.found);
  } else {
    save();
    return false;
  }
  return true;
}
