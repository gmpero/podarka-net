import { CONFIG } from "./settings.js";
import { GAME_IDS } from "./content.js";

export function isFreePlay(progress) {
  return progress.global?.current === 3;
}

export function isVip(progress) {
  return progress.global?.current === 4;
}

export function usesLevelTwo(progress, game) {
  return progress.global?.current === 2 || isVip(progress) || (isFreePlay(progress) && progress.versions?.[game] === 2);
}

export function drawGameVersions(random = Math.random) {
  return Object.fromEntries(GAME_IDS.map(id => [id, random() < CONFIG.cycles.INITIAL_CLASSIC_CHANCE ? 1 : 2]));
}

// Only settled VIP choices with a possible loss advance this counter.
export function vipLossChance(progress) {
  if (!isVip(progress) || progress.achievements.vipLoss) return undefined;
  const next = (progress.events.vipEligible ?? 0) + 1;
  return CONFIG.vip.LOSS_STEPS.findLast(([first]) => next >= first)[1];
}
