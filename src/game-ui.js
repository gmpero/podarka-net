import { GAME_UI_TEXT } from "./content/games.js";
import { SYMBOL_NAMES, SLOT_SYMBOLS, SCRATCH_ART_NAMES, BOX_LOSS_ITEMS } from "./content.js";
import { state } from "./state.js";
import { $ } from "./dom.js";
import { activeRoundGame } from "./rules.js";
import { ITEMS } from "./content/items.js";
import { isVip } from "./game-variants.js";

function renderRoundNavigation() {
  const disabled = String(Boolean(activeRoundGame(state)));
  for (const tab of $("navigation").querySelectorAll("[data-tab]")) {
    tab.setAttribute("aria-disabled", disabled);
  }
}

function symbolIcon(symbol) {
  const img = new Image();
  const prefix = BOX_LOSS_ITEMS[symbol] ? "box" : SCRATCH_ART_NAMES[symbol] ? "scratch" : SLOT_SYMBOLS[symbol] ? "slot" : "icon";
  img.src = ITEMS[symbol]?.image ?? (symbol === "real" ? "assets/images/games/icon-jackpot.png" : "assets/images/games/" + prefix + "-" + symbol + ".png");
  img.alt = symbolName(symbol);
  return img;
}

function symbolName(symbol) {
  if (ITEMS[symbol]) return ITEMS[symbol].name;
  if (symbol === "real") return "Настоящий джекпот";
  return BOX_LOSS_ITEMS[symbol]?.name ?? SCRATCH_ART_NAMES[symbol] ?? SLOT_SYMBOLS[symbol] ?? SYMBOL_NAMES[symbol];
}

function renderAttempts(element, id, count) {
  if (isVip(state)) {
    element.textContent = String(count);
    element.setAttribute("aria-label", `Попыток: ${count}`);
    return;
  }
  const won = id in state.digits;
  element.textContent = `${count} / ${won ? "🎉" : "?"}`;
  element.setAttribute("aria-label", `Попыток: ${count}. ${won ? "Цифра получена." : "Цифра ещё не получена."}`);
}

function renderFixedCost(amount) {
  const cost = document.createElement("div");
  cost.className = "stakes fixed-cost";
  cost.textContent = GAME_UI_TEXT.COST(amount);
  return cost;
}

export { symbolIcon, symbolName, renderAttempts, renderFixedCost, renderRoundNavigation };
