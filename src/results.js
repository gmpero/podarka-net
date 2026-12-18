import { CONFIG } from "../game.config.js";
import { credit, winPayout } from "./economy.js";
import { celebrateJackpot } from "./victory.js";
import { awardDigit } from "./progression.js";
import { state } from "./state.js";
import { isFreePlay } from "./game-variants.js";
import { recordEvent } from "./achievements.js";

// Вызывается один раз при завершении ранее определённого раунда.
export function settleResult(game, outcome, amount) {
  const payout = outcome === "jackpot" && isFreePlay(state) ? winPayout(amount, "real")
    : outcome === "win" || outcome === "real" ? winPayout(amount, outcome)
    : outcome === "bonus" && game === "wheel" ? CONFIG.wheel.BONUS_COINS
    : outcome === "jackpot" && game === "wheel" ? amount : 0;
  credit(payout);
  if (outcome === "jackpot") awardDigit(game);
  if (outcome === "real") recordEvent("jackpot");
  if (outcome === "real" || outcome === "hammer") celebrateJackpot(game, outcome, payout);
  if (outcome === "jackpot") celebrateJackpot(game);
  if (outcome === "win" || (outcome === "bonus" && game === "wheel")) celebrateJackpot(game, "win");
  return payout;
}
