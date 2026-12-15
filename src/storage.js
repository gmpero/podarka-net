import { CONFIG } from "../game.config.js";
import { progressKey } from "./personalization.js";

function readProgress() {
  return JSON.parse(localStorage.getItem(progressKey(CONFIG.storage.STORAGE_KEY)));
}
function storeProgress(progress) {
  try {
    localStorage.setItem(progressKey(CONFIG.storage.STORAGE_KEY), JSON.stringify(progress));
  } catch {
    // Игра продолжает работать при недоступном хранилище.
  }
}

export { readProgress, storeProgress };
