import { cardProgress, recordEvent } from "./achievements.js";
import { CARDS_TEXT } from "./content/cards.js";
import { CONFIG } from "../game.config.js";
import { GAME_IDS, RECOVERY_CARD_COLORS } from "./content.js";
import { $ } from "./dom.js";
import { pick } from "./random.js";
import { renderScreen } from "./navigation-hooks.js";
import { state, save } from "./state.js";
import { credit, minimumCost } from "./economy.js";

let openRecoveryCard = null;

function recoveryTabs() {
  return ["chat", "games", ...GAME_IDS].filter(tab => tab !== "slot" || !state.slot.adDefense?.active);
}

function relocateSlotRecoveryCards() {
  const destinations = recoveryTabs();
  for (const card of state.recoveryCards) {
    if (card.tab === "slot" && !card.redeemed) card.tab = pick(destinations);
  }
}

function offerRecoveryCard(game) {
  if (state.global.current > 1 || !CONFIG.cards.SPAWN_ON_LOW_BALANCE || !state.gamesUnlocked || !state.cardActivated ||
      state.balance >= minimumCost(game) || state.pendingSpin || state.slot.round?.endAt ||
      (game === "scratch" && state.scratch.round && !state.scratch.round.result) ||
      state.recoveryCards.some(card => !card.redeemed)) return;
  if (state.recoveryCards.length >= CONFIG.cards.LIMIT) {
    state.recoverySupport = true;
    return;
  }
  const used = new Set([CONFIG.cards.CARD_PIN, ...state.recoveryCards.map(card => card.pin)]);
  const [lowestPin, highestPin] = CONFIG.cards.PIN_RANGE;
  const [lowestCoins, highestCoins] = CONFIG.cards.COINS;
  let number = lowestPin + Math.floor(Math.random() * (highestPin - lowestPin + 1));
  while (number !== highestPin && used.has(String(number))) number++;
  if (used.has(String(number))) {
    number = lowestPin;
    while (number <= highestPin && used.has(String(number))) number++;
  }
  if (number > highestPin) {
    state.recoverySupport = true;
    return;
  }
  state.recoveryCards.push({
    pin: String(number),
    coins: lowestCoins + Math.floor(Math.random() * (highestCoins - lowestCoins + 1)),
    color: pick(Object.keys(RECOVERY_CARD_COLORS)),
    tab: pick(recoveryTabs()),
    flipped: false,
    pinSeen: false,
    redeemed: false
  });
}

function recoveryCardOn(tab) {
  return state.recoveryCards.find(card => !card.redeemed && card.tab === tab);
}

function renderRecoveryCard(tab) {
  const card = recoveryCardOn(tab);
  const edge = $("recovery-card");
  edge.hidden = !card || !state.gamesUnlocked;
  if (card) {
    edge.dataset.color = card.color;
    edge.dataset.screen = tab;
  }
}

function renderCard() {
  const card = $("flip-card");
  const recovery = openRecoveryCard;
  const flipped = recovery?.flipped ?? state.cardFlipped;
  const pin = recovery?.pin ?? CONFIG.cards.CARD_PIN;
  card.dataset.color = recovery?.color ?? "";
  $("card-title").textContent = recovery ? `${RECOVERY_CARD_COLORS[recovery.color]} бонусная карта` : CARDS_TEXT.WELCOME_TITLE;
  const serial = recovery ? String(state.recoveryCards.indexOf(recovery) + 2).padStart(4, "0") : "0001";
  $("club-card-number").textContent = `2026  1225  0000  ${serial}`;
  $("recovery-card-value").hidden = !recovery;
  $("recovery-card-value").textContent = recovery ? `${recovery.coins} монет` : "";
  $("recovery-topup").hidden = !recovery?.pinSeen;
  $("card-front").hidden = flipped;
  $("card-back").hidden = !flipped;
  $("card-back-pin").textContent = flipped ? pin : "";
  $("card-hint").textContent = flipped
    ? CARDS_TEXT.PIN_HINT
    : CARDS_TEXT.FLIP_HINT;
  const progress = cardProgress();
  if (progress) $("card-hint").textContent += " Активировано " + progress.redeemed + " из " + progress.needed + ". Осталось " + progress.remaining + ".";
  card.setAttribute("aria-label", flipped
    ? `PIN ${pin}. Показать лицевую сторону`
    : "Бонусная карта клуба. Показать PIN на обороте");
}

function initCards() {
  $("lost-card").addEventListener("click", () => {
    openRecoveryCard = null;
    state.cardFound = true;
    save();
    renderCard();
    $("card-dialog").showModal();
  });
  $("recovery-card").addEventListener("click", () => {
    openRecoveryCard = recoveryCardOn(state.activeTab);
    if (!openRecoveryCard) return;
    openRecoveryCard.found = true;
    save();
    renderCard();
    $("card-dialog").showModal();
  });
  $("flip-card").addEventListener("click", () => {
    if (openRecoveryCard) {
      openRecoveryCard.flipped = !openRecoveryCard.flipped;
      openRecoveryCard.pinSeen = true;
    } else {
      state.cardFlipped = !state.cardFlipped;
      state.pinSeen = true;
    }
    save();
    renderCard();
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      $("flip-card").animate([{ transform: "rotateY(90deg)" }, { transform: "rotateY(0)" }], CONFIG.cards.FLIP_MS);
    }
  });
  function openTopup() {
    $("topup-form").reset();
    $("topup-error").textContent = "";
    $("topup-dialog").showModal();
  }
  $("open-topup").addEventListener("click", openTopup);
  $("recovery-topup").addEventListener("click", () => {
    $("card-dialog").close();
    openTopup();
  });
  $("close-topup").addEventListener("click", () => $("topup-dialog").close());
  $("topup-form").addEventListener("submit", event => {
    event.preventDefault();
    const pin = $("card-pin").value.trim();
    if (!redeemCard(pin)) {
      $("topup-error").textContent = CARDS_TEXT.BAD_PIN;
      return;
    }
    save();
    $("topup-dialog").close();
    renderScreen();
    if (state.activeTab === "games" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      $("club-balance").animate([{ transform: "scale(1.12)" }, { transform: "scale(1)" }], CONFIG.cards.PULSE_MS);
    }
  });
}

function redeemCard(pin) {
  if (state.global.current > 1) return false;
  const card = state.recoveryCards.find(item => item.pin === pin && item.pinSeen && !item.redeemed);
  if (card) {
    card.redeemed = true;
    credit(card.coins);
    recordEvent("card");
    return true;
  }
  if (state.cardActivated || !state.pinSeen || pin !== CONFIG.cards.CARD_PIN) return false;
  state.cardActivated = true;
  credit(CONFIG.cards.CARD_COINS);
  recordEvent("card");
  return true;
}

function clearOpenCard() {
  openRecoveryCard = null;
}

export { offerRecoveryCard, renderRecoveryCard, initCards, redeemCard, clearOpenCard, relocateSlotRecoveryCards };
