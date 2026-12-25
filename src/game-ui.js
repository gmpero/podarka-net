import { GAME_UI_TEXT } from "./content/games.js";
import { SYMBOL_NAMES, SLOT_SYMBOLS, SCRATCH_ART_NAMES, BOX_LOSS_ITEMS } from "./content.js";
import { selectedStake, changeStake, canPlay } from "./economy.js";
import { CONFIG } from "./settings.js";
import { state, save } from "./state.js";
import { $, button } from "./dom.js";
import { activeRoundGame } from "./rules.js";
import { ITEMS } from "./content/items.js";
import { isVip } from "./game-variants.js";

const sharedSymbolArt = {
  bonus: "assets/images/games/icon-bonus.png",
  real: "assets/images/games/icon-jackpot.png",
};

function renderRoundNavigation() {
  const disabled = String(Boolean(activeRoundGame(state)));
  for (const tab of $("navigation").querySelectorAll("[data-tab]")) {
    tab.setAttribute("aria-disabled", disabled);
  }
}

function symbolIcon(symbol) {
  const img = new Image();
  return setSymbolIcon(img, symbol);
}

function setSymbolIcon(img, symbol) {
  const prefix = BOX_LOSS_ITEMS[symbol] ? "box" : SCRATCH_ART_NAMES[symbol] ? "scratch" : SLOT_SYMBOLS[symbol] ? "slot" : "icon";
  img.src = ITEMS[symbol]?.image ?? sharedSymbolArt[symbol] ?? `assets/images/games/${prefix}-${symbol}.png`;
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

function stakeStepButton(direction, change) {
  const control = button(direction > 0 ? "+" : "−", "button green", event => {
    if (!repeated || !event?.detail) change(direction);
  });
  const sign = direction > 0 ? "Увеличить" : "Уменьшить";
  control.setAttribute("aria-label", sign + " ставку на " + CONFIG.economy.STAKE_STEP);
  let timer, repeated = false;
  const stop = () => clearTimeout(timer);
  control.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) return;
    stop();
    repeated = false;
    control.setPointerCapture(event.pointerId);
    const start = performance.now();
    const repeat = () => {
      if (!control.isConnected || control.disabled || document.hidden) return;
      repeated = true;
      if (change(direction)) timer = setTimeout(repeat, performance.now() - start > 1200 ? 50 : 135);
    };
    timer = setTimeout(repeat, 400);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) control.addEventListener(type, stop);
  return control;
}

export function renderStakeControls(panel, owner, spin, label, locked, pending) {
  panel.classList.add("stakes", "stake-picker");
  panel.setAttribute("role", "group");
  panel.setAttribute("aria-label", "Ставка");
  spin.classList.add("stake-spin");
  if (!panel.childElementCount) {
    const change = action => panel.changeStake(action);
    const output = document.createElement("output");
    output.setAttribute("aria-label", "Ставка в монетах");
    panel.append(stakeStepButton(-1, change), output, stakeStepButton(1, change),
      button("Всё", "button stake-all", () => change("all")));
  }
  const [minus, output, plus, all] = panel.children;
  function update() {
    const selected = selectedStake(owner);
    const amount = pending?.amount ?? selected.amount;
    const disabled = locked || Boolean(pending) || !canPlay(selected.amount);
    minus.disabled = disabled || amount <= CONFIG.economy.MIN_STAKE;
    plus.disabled = disabled || amount >= selected.limit;
    all.disabled = spin.disabled = disabled;
    all.setAttribute("aria-pressed", String(pending ? owner.stake === "all" : selected.id === "all"));
    const text = String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
    if (output.textContent !== text) {
      output.textContent = text;
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        output.animate?.([{ opacity: .6 }, { opacity: 1 }], CONFIG.visuals.STAKE_TRANSITION_MS);
      }
    }
    const caption = label(text);
    spin.textContent = caption;
    spin.setAttribute("aria-label", caption);
    if (spin.id === "spin" && !pending && spin.clientWidth && spin.scrollWidth > spin.clientWidth) {
      spin.textContent = "Депнуть · " + text + " монет";
    }
  }
  panel.changeStake = action => {
    if (locked || pending || !changeStake(owner, action)) return false;
    save();
    update();
    return true;
  };
  update();
}

function renderFixedCost(amount) {
  const cost = document.createElement("div");
  cost.className = "stakes fixed-cost";
  cost.textContent = GAME_UI_TEXT.COST(amount);
  return cost;
}

export { symbolIcon, setSymbolIcon, symbolName, renderAttempts, renderFixedCost, renderRoundNavigation };
