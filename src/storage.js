import { CONFIG } from "../game.config.js";
import { progressKey } from "./personalization.js";

let protectedRaw;
function readProgress() {
  const raw = localStorage.getItem(progressKey(CONFIG.storage.STORAGE_KEY));
  protectedRaw = raw;
  return JSON.parse(raw);
}

// Keep an exact copy before migrating or repairing an unfamiliar record.
function acceptProgress() {
  protectedRaw = null;
}
function storeProgress(progress) {
  try {
    const key = progressKey(CONFIG.storage.STORAGE_KEY);
    if (protectedRaw != null) {
      const base = key + ":recovery";
      for (let i = 0; ; i++) {
        const backup = i ? base + ":" + i : base;
        const existing = localStorage.getItem(backup);
        if (existing === protectedRaw) break;
        if (existing == null) {
          localStorage.setItem(backup, protectedRaw);
          break;
        }
      }
      acceptProgress();
    }
    localStorage.setItem(key, JSON.stringify(progress));
    return true;
  } catch {
    // Игра продолжает работать при недоступном хранилище.
    return false;
  }
}

export { readProgress, storeProgress, acceptProgress };
