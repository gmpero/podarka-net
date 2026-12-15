import { CONFIG } from "../game.config.js";

function readProgress() {
  return JSON.parse(localStorage.getItem(CONFIG.storage.STORAGE_KEY));
}
function storeProgress(progress) {
  try {
    localStorage.setItem(CONFIG.storage.STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Игра продолжает работать при недоступном хранилище.
  }
}

export { readProgress, storeProgress };
