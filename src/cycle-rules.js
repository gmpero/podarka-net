import { CONFIG } from "./settings.js";
import { GAME_IDS } from "./content.js";
import { isFreePlay } from "./game-variants.js";
import { randomInt } from "./random.js";

export function cycleJackpotTargets() {
  return Object.fromEntries(GAME_IDS.map(game => [game, randomInt(CONFIG.cycles.JACKPOT_INTERVAL)]));
}

export function cycleOutcome(progress, game, attempt, random = Math.random) {
  const targets = progress.cycleJackpots ??= cycleJackpotTargets();
  if (!Number.isSafeInteger(targets[game]) || targets[game] < 1) {
    targets[game] = attempt - 1 + randomInt(CONFIG.cycles.JACKPOT_INTERVAL, random);
  }
  if (attempt >= targets[game]) return game in progress.digits ? "real" : "jackpot";
  return random() < CONFIG.cycles.WIN_CHANCE ? "win" : "lose";
}

export function rescheduleCycleJackpot(progress, game, attempt) {
  const targets = progress.cycleJackpots ??= cycleJackpotTargets();
  targets[game] = attempt + randomInt(CONFIG.cycles.JACKPOT_INTERVAL);
}

export function finishCycleRound(progress, game, attempt, outcome) {
  if (!isFreePlay(progress)) return;
  if (outcome === "jackpot" || outcome === "real") rescheduleCycleJackpot(progress, game, attempt);
  const current = progress.versions?.[game] ?? 1;
  (progress.nextVersions ??= {})[game] = Math.random() < CONFIG.cycles.VARIANT_SWITCH_CHANCE ? 3 - current : current;
}

export function useNextVersion(progress, game) {
  const next = progress.nextVersions?.[game];
  if (!isFreePlay(progress) || (next !== 1 && next !== 2)) return false;
  const changed = progress.versions[game] !== next;
  progress.versions[game] = next;
  delete progress.nextVersions[game];
  return changed;
}
