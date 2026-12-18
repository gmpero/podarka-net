import { GAME_IDS } from "./content.js";

export function isFreePlay(progress) {
  return progress.global?.current === 3;
}

export function usesLevelTwo(progress, game) {
  return progress.global?.current === 2 || (isFreePlay(progress) && progress.versions?.[game] === 2);
}

export function drawGameVersions(random = Math.random) {
  return Object.fromEntries(GAME_IDS.map(id => [id, random() < .5 ? 1 : 2]));
}
