import { ITEMS } from "./content/items.js";

function validItem(id) {
  return typeof id === "string" && Object.hasOwn(ITEMS, id);
}

export function restoreItems(raw) {
  const unlocked = {};
  const owned = {};
  for (const id of Object.keys(ITEMS)) {
    if (raw?.unlocked?.[id] === true) unlocked[id] = true;
    if (raw?.owned?.[id] === true) owned[id] = true;
  }
  const pending = validItem(raw?.pending) && unlocked[raw.pending] && !owned[raw.pending] ? raw.pending : null;
  return { unlocked, owned, pending };
}

// Старые профили хранят вещи в разных снимках. Объединяем только
// полученные награды, оставляя условия выдачи и очередь на своём уровне.
export function syncOwnedItems(progress) {
  const { items, hammer, global } = progress;
  for (const local of [progress, ...Object.values(global.snapshots)]) {
    for (const id of Object.keys(ITEMS)) {
      if (local.items?.owned?.[id] === true) items.owned[id] = true;
    }
    if (local.hammer?.earned === true || local.hammer?.held === true) items.owned.hammer = true;
  }
  if (items.owned.hammer && !hammer.used) {
    hammer.earned = true;
    hammer.held = true;
  }
  if (items.pending && items.owned[items.pending]) items.pending = null;
}

export function unlockItem(progress, id) {
  if (progress.global.current < 2 || !validItem(id) || progress.items.unlocked[id]) return false;
  progress.items.unlocked[id] = true;
  return true;
}

export function hasItem(progress, id) {
  return validItem(id) && (id === "hammer" ? progress.hammer.held : progress.items.owned[id] === true);
}

// Сохранение выполняет вызывающий код вместе с результатом испытания.
export function findItem(progress, id) {
  if (progress.global.current < 2 || !validItem(id) || !progress.items.unlocked[id] ||
      progress.items.pending || progress.items.owned[id] || (id === "hammer" && progress.hammer.earned)) return false;
  progress.items.pending = id;
  return true;
}

export function takeItem(progress, id) {
  if (!validItem(id) || progress.items.pending !== id) return false;
  if (id === "hammer") progress.hammer = { earned: true, held: true, used: false };
  progress.items.owned[id] = true;
  progress.items.pending = null;
  return true;
}

export function contextualItem(progress, id, game) {
  return hasItem(progress, id) && ITEMS[id].game === game ? ITEMS[id] : null;
}
