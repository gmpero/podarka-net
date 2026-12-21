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
