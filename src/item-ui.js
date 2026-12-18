import { ITEMS } from "./content/items.js";
import { $ } from "./dom.js";
import { contextualItem, takeItem } from "./items.js";
import { renderScreen } from "./navigation-hooks.js";
import { isVictoryActive } from "./rules.js";
import { state, save } from "./state.js";

export function itemIcon(id, game) {
  const item = contextualItem(state, id, game);
  if (!item) return null;
  const image = new Image();
  image.className = "context-item";
  image.src = item.image;
  image.alt = item.name;
  return image;
}

export function renderItemReward() {
  const dialog = $("item-reward");
  const item = ITEMS[state.items.pending];
  if (!item) {
    if (dialog.open) dialog.close();
    return;
  }
  if (dialog.open || !$("startup-loader").hidden || isVictoryActive(state) ||
      state.boxes.round?.openingUntil > Date.now() || document.querySelector("dialog[open]")) return;
  dialog.dataset.item = state.items.pending;
  $("item-reward-image").src = item.image;
  $("item-reward-name").textContent = item.name;
  $("item-reward-description").textContent = item.description;
  $("item-reward-claim").textContent = item.claim;
  dialog.showModal();
}

export function initItemReward() {
  const dialog = $("item-reward");
  dialog.addEventListener("cancel", event => event.preventDefault());
  $("item-reward-form").addEventListener("submit", event => {
    event.preventDefault();
    if (!dialog.open || !takeItem(state, state.items.pending)) return;
    save();
    dialog.close();
    renderScreen();
  });
  document.addEventListener("close", renderItemReward, true);
}
