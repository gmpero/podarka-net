import { CONFIG } from "./settings.js";
import { activeRoundGame } from "./rules.js";
import { syncOwnedItems, unlockItem } from "./items.js";
import { GAME_IDS } from "./content.js";
import { newPlayStatistics, restorePlayStatistics } from "./play-statistics.js";

export const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
const valid = id => Number.isInteger(id) && id >= 1 && id <= CONFIG.levels.length;

// Active level fields stay at the root for existing game modules and test saves.
// Only inactive levels live in snapshots. No duplicated balances or round data.
export function localSnapshot({ formatVersion, global, achievements, ...local }) {
  return local;
}

export function createGlobal() {
  return { current: 1, unlocked: [1], finished: false, snapshots: {}, statistics: {}, playStatistics: newPlayStatistics() };
}

export function restoreGlobal(raw) {
  const global = createGlobal();
  if (!isRecord(raw)) return global;
  global.playStatistics = restorePlayStatistics(raw.playStatistics);
  global.current = valid(raw.current) ? raw.current : 1;
  global.finished = raw.finished === true;
  if (isRecord(raw.credits)) global.credits = { ...raw.credits };
  global.highestBalance = count(raw.highestBalance);
  if (isRecord(raw.cycleTotals)) {
    global.cycleTotals = Object.fromEntries([...GAME_IDS, "armoredHits"].map(id => [id, count(raw.cycleTotals[id])]));
  }
  const ids = Array.isArray(raw.unlocked) ? raw.unlocked.filter(valid) : [];
  const highest = ids.reduce((max, id) => Math.max(max, id), global.current);
  for (let id = 1; id <= highest; id++) {
    if (id > 1) global.unlocked.push(id);
    const snapshot = raw.snapshots?.[id];
    if (id !== global.current && isRecord(snapshot)) global.snapshots[id] = localSnapshot(snapshot);
  }
  return global;
}

export function levelAttempts(local) {
  return {
    wheel: count(local.spinCount),
    slot: count(local.slot.attempts - Number(Boolean(local.slot.round?.endAt))),
    boxes: count(local.boxes.attempts) + count(local.boxes.extraOpened),
    scratch: count(local.scratch.attempts - Number(Boolean(local.scratch.round && !local.scratch.round.result))),
    armoredHits: count(local.slot.armored?.hits),
  };
}

export function balanceLimit(level) {
  return level >= 3 ? CONFIG.economy.LATE_MAX_BALANCE : CONFIG.economy.MAX_BALANCE;
}

export function highestLevelBalance(progress) {
  return Math.max(count(progress.global.highestBalance), count(progress.balance),
    ...Object.values(progress.global.snapshots).map(local => count(local.balance)));
}

export function totals(progress) {
  const keys = [...GAME_IDS, "armoredHits"];
  const stats = { ...Object.fromEntries(keys.map(id => [id, count(progress.global.cycleTotals?.[id])])), support: 0 };
  for (const local of [progress, ...Object.values(progress.global.snapshots)]) {
    const attempts = levelAttempts(local);
    for (const id of keys) stats[id] += attempts[id];
    stats.support += count(local.recoveryReplies);
  }
  return stats;
}

export function syncProgress(progress) {
  syncOwnedItems(progress);
  const { current } = progress.global;
  if (current === 2 && progress.spinCount >= CONFIG.wheel.COMPASS_UNLOCK_SPINS) unlockItem(progress, "compass");
  progress.global.highestBalance = highestLevelBalance(progress);
  progress.global.statistics = totals(progress);
  const prefix = current + "/" + progress.cycle + "/";
  for (const game of ["wheel", "slot", "boxes", "scratch"]) {
    const round = game === "wheel" ? progress.pendingSpin : progress[game].round;
    if (!round) continue;
    const number = game === "wheel" ? round.number : progress[game].attempts + Number(game === "boxes" && !!round.choosing);
    progress.roundIds[game] = prefix + game + "/" + number;
  }
  if (archiveAvailable(progress)) progress.events.archiveAvailable = true;
}

export function canSwitch(progress, target) {
  return valid(target) && progress.global.current !== target &&
    progress.global.unlocked.includes(target) && !progress.events.unpack && !activeRoundGame(progress) &&
    !progress.items.pending && !progress.support.pending &&
    (progress.global.current > 1 || !progress.scratch.special?.pendingCheck);
}

export function levelPickerAvailable(progress) {
  return progress.global.unlocked.includes(3);
}

export function archiveAvailable(progress) {
  if (progress.global.current === 3) return progress.events.vipAvailable === true;
  return progress.global.current < 3 && progress.storyComplete;
}
