import { CONFIG } from "../game.config.js";
import { credit, winPayout } from "./economy.js";
import { celebrateJackpot } from "./victory.js";
import { awardDigit } from "./progression.js";
import { state } from "./state.js";
import { isFreePlay } from "./game-variants.js";
import { recordEvent, recordVipOutcome } from "./achievements.js";
import { recordRoundStatistics } from "./play-statistics.js";

// Вызывается один раз при завершении ранее определённого раунда.
export function settleResult(game, outcome, amount, multiplier = 1) {
  const payout = outcome === "jackpot" && isFreePlay(state) ? winPayout(amount, "real")
    : outcome === "win" || outcome === "real" ? winPayout(amount, outcome)
    : outcome === "bonus" && game === "wheel" ? CONFIG.wheel.BONUS_COINS
    : outcome === "jackpot" && game === "wheel" ? amount : 0;
  const paid = credit(payout * multiplier);
  if (amount > 0 && game !== "boxes") {
    const returnsStake = game === "wheel" && outcome === "jackpot" && state.global.current === 1;
    recordRoundStatistics(state.global.playStatistics, returnsStake ? "jackpotReturn" : outcome, returnsStake ? 0 : paid);
  }
  recordVipOutcome(game, outcome);
  if (outcome === "jackpot") awardDigit(game);
  if (outcome === "real") recordEvent("jackpot");
  if (outcome === "real" || outcome === "hammer") celebrateJackpot(game, outcome, paid);
  if (outcome === "jackpot") celebrateJackpot(game);
  if (outcome === "win" || (outcome === "bonus" && game === "wheel")) celebrateJackpot(game, "win");
  return paid;
}
