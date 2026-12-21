import { CONFIG } from "../settings.js";
import { pick, randomInt } from "../random.js";
import { SCRATCH_ART_NAMES } from "../content.js";

export const ordinarySymbols = ["win", "bonus", "lose", "red-bauble", "green-bauble", ...Object.keys(SCRATCH_ART_NAMES)];

export function newLevelScratchCard(progress, attempt, random = Math.random) {
  const { scratch: config } = CONFIG;
  const hasDigit = "scratch" in progress.digits;
  if (!hasDigit) progress.scratch.level2PrizeAt ??= randomInt(config.LEVEL2_PRIZE_RANGE, random);
  const compass = progress.items.unlocked.compass && !progress.items.owned.compass &&
    attempt >= config.COMPASS_FIRST && (attempt - config.COMPASS_FIRST) % config.COMPASS_INTERVAL === 0;
  const story = !hasDigit && attempt >= progress.scratch.level2PrizeAt;
  const roll = random();
  const repeatChance = hasDigit ? config.LEVEL2_REPEAT_CHANCE : 0;
  const outcome = compass ? "compass" : story ? "jackpot"
    : roll < repeatChance ? "real" : roll < repeatChance + config.SCRATCH_WIN_CHANCE ? "win" : "lose";
  const matchSymbol = outcome === "win" ? pick(ordinarySymbols, random)
    : outcome === "compass" ? "compass" : outcome === "jackpot" || outcome === "real" ? "jackpot" : null;
  const symbols = matchSymbol ? Array(config.MATCHES).fill(matchSymbol) : [];
  if (!compass) symbols.push(...Array(randomInt([1, 3], random)).fill("bomb"));
  const pool = ordinarySymbols.filter(symbol => symbol !== matchSymbol).flatMap(symbol => Array(config.MATCHES - 1).fill(symbol));
  while (symbols.length < config.CELLS) symbols.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  for (let index = symbols.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [symbols[index], symbols[other]] = [symbols[other], symbols[index]];
  }
  return { mode: "level2", attempt, amount: config.SCRATCH_COST, outcome, matchSymbol, symbols, revealed: [], result: "" };
}

export function levelScratchCanClaim(round) {
  return Boolean(round?.mode === "level2" && !round.result && round.matchSymbol && round.matchSymbol !== "compass" &&
    round.revealed.filter(index => round.symbols[index] === round.matchSymbol).length >= CONFIG.scratch.MATCHES);
}
