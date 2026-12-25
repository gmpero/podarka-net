import { CONFIG } from './settings.js';
import { renderChatBadge } from "./chat-events.js";
import { renderAchievementUI } from "./achievements.js";
import { renderAgreement } from "./agreement.js";
import { NAVIGATION_TEXT, SLOT_TEXT } from "./content/games.js";
import { CONTENT, GAME_NAMES, GAME_IDS } from "./content.js";
import { $, button, reconcileChildren } from "./dom.js";
import { state, save } from "./state.js";
import { minimumCost } from "./economy.js";
import { giftNumber } from "./progression.js";
import { offerRecoveryCard, renderRecoveryCard } from "./cards.js";
import { renderChat, closeChat, renderSupportShortcut } from "./chat.js";
import { renderWheel, setWheelPosition } from "./games/wheel.js";
import { renderSlot, leaveSlot } from "./games/slot.js";
import { renderBoxes } from "./games/boxes.js";
import { renderScratch } from "./games/scratch.js";
import { renderAttempts, renderRoundNavigation } from "./game-ui.js";
import { activeRoundGame, isArmoredSlot } from "./rules.js";
import { closeRobotCheck } from "./robot-check.js";
import { canInstallAdblock, closeAdblockDialogs, showScratchLicense } from "./adblock.js";
import { syncMusicZone } from "./audio.js";
import { setLevelTheme } from "./level-theme.js";
import { VIP_CHAT } from "./content/vip.js";
import { levelPickerAvailable } from "./levels.js";
import { renderItemReward } from "./item-ui.js";
import { LEVEL_BOXES } from "./content/level-boxes.js";
import { LEVEL_SCRATCH } from "./content/level-scratch.js";
import { leaveCompassWheel } from "./games/wheel-compass.js";
import { isFreePlay, isVip, usesLevelTwo } from "./game-variants.js";
import { useNextVersion } from "./cycle-rules.js";

const GAME_ART = {
  slot: "slot-cabinet.png",
  wheel: "wheel-base.png",
  boxes: "icon-jackpot.png",
  scratch: "icon-win.png"
};

function showGameWelcome(tab) {
  const dialog = $("game-welcome");
  if (dialog.open && dialog.dataset.game !== tab) dialog.close();
  if (isFreePlay(state) || isVip(state) || (tab === "slot" && isArmoredSlot(state))) return;
  const welcome = tab === "boxes" && usesLevelTwo(state, "boxes")
    ? [GAME_NAMES.boxes, LEVEL_BOXES.description, "К коробкам"]
    : tab === "scratch" && usesLevelTwo(state, "scratch")
      ? [GAME_NAMES.scratch, LEVEL_SCRATCH.description, "К скретч-картам"] : CONTENT.GAME_WELCOMES[tab];
  if (!welcome || dialog.open || $("scratch-license").open || $("item-reward").open || state.gameWelcomesShown[tab] || !$("startup-loader").hidden) return;
  const [title, note, enter] = welcome;
  $("game-welcome-title").textContent = title;
  $("game-welcome-note").textContent = note;
  $("game-welcome-enter").textContent = enter;
  dialog.dataset.game = tab;
  dialog.showModal();
  state.gameWelcomesShown[tab] = true;
  save();
}

let displayedTab;
let displayedCycle;

function renderLevelOptions() {
  const list = $("level-options");
  const existing = new Map(Array.from(list.children, option => [Number(option.dataset.level), option]));
  const options = state.global.unlocked.map(id => {
    let option = existing.get(id);
    if (!option) {
      option = document.createElement("button");
      option.type = "button";
      option.dataset.level = id;
      const level = CONFIG.levels[id - 1];
      if (level.version === "vip") {
        const base = CONFIG.levels[0].title;
        const suffix = document.createElement("sup");
        suffix.textContent = level.title.slice(base.length).trim();
        option.append(base, suffix);
        option.setAttribute("aria-label", level.title);
      } else {
        option.textContent = level.title;
      }
    }
    option.disabled = id === state.global.current;
    if (option.disabled) option.setAttribute("aria-current", "true");
    else option.removeAttribute("aria-current");
    return option;
  });
  reconcileChildren(list, options);
}

function renderScreen() {
  if (isFreePlay(state) && displayedCycle !== state.cycle && !state.pendingSpin) {
    leaveSlot(true);
    leaveCompassWheel();
    setWheelPosition(state.position);
  }
  displayedCycle = isFreePlay(state) ? state.cycle : undefined;
  setLevelTheme(state.global.current);
  const entry = state.currentScreen === "level-entry" && state.global.current > 1;
  $("level-entry").hidden = !entry;
  const title = CONFIG.levels[state.global.current - 1].title;
  const previousLevel = CONFIG.levels[state.global.current - 2];
  const levelTitle = $("level-title");
  $("level-suffix").textContent = title.slice(CONFIG.levels[0].title.length);
  const picker = $("level-picker");
  picker.hidden = !levelPickerAvailable(state);
  levelTitle.disabled = !previousLevel && picker.hidden;
  levelTitle.title = previousLevel ? "Вернуться в " + previousLevel.title : picker.hidden ? "" : "Выбрать уровень";
  levelTitle.setAttribute("aria-label", levelTitle.title ? title + ". " + levelTitle.title : title);
  renderLevelOptions();
  if (picker.hidden) picker.open = false;
  if (entry) {
    $("level-name").textContent = title;
  }
  const pastCaptcha = state.currentScreen === "cabinet";
  const cabinet = pastCaptcha && state.agreement.accepted;
  const lockedGame = cabinet && state.gamesUnlocked && activeRoundGame(state);
  if (lockedGame && state.activeTab !== lockedGame) {
    state.activeTab = state.support.game = lockedGame;
    save();
  }
  $("captcha").hidden = pastCaptcha || entry;
  $("agreement").hidden = !pastCaptcha || cabinet;
  const tab = cabinet && state.gamesUnlocked ? state.activeTab : "chat";
  if (displayedTab === "slot" && tab !== "slot") leaveSlot();
  if (displayedTab === "wheel" && tab !== "wheel") leaveCompassWheel();
  if (displayedTab === "scratch" && tab !== "scratch") closeRobotCheck();
  if (displayedTab !== tab && (displayedTab === "scratch" || displayedTab === "games")) closeAdblockDialogs();
  displayedTab = tab;
  syncMusicZone(!$("startup-loader").hidden || !cabinet ? "intro" : state.global.credits?.mode ? "credits" : tab);
  $("chat").hidden = !cabinet || tab !== "chat";
  if ($("chat").hidden) closeChat();
  $("wheel").hidden = !cabinet || tab !== "wheel";
  $("games").hidden = !cabinet || tab !== "games";
  $("challenge").hidden = !cabinet || !["slot", "boxes", "scratch"].includes(tab);
  $("navigation").hidden = !cabinet || !state.gamesUnlocked;
  renderRoundNavigation();
  renderRecoveryCard(cabinet ? tab : "captcha");
  renderChatBadge();
  renderAchievementUI(cabinet && tab === "games");
  for (const tab of $("navigation").querySelectorAll("[data-tab]")) {
    if (tab.dataset.tab === state.activeTab || (tab.dataset.tab === "games" && state.activeTab !== "chat")) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  if (entry) return;
  if (!cabinet) {
    if (pastCaptcha) renderAgreement();
    else showGameWelcome("captcha");
    return;
  }
  if (tab === "chat") renderChat();
  else if (tab === "games") renderGames();
  else if (tab === "wheel") renderWheel();
  else renderChallenge(tab);
  renderItemReward();
  showGameWelcome(tab);
}

function selectTab(tab) {
  if (!state.captchaDone || !state.agreement.accepted || (tab !== "chat" && !state.gamesUnlocked)) return;
  if (activeRoundGame(state) || state.items.pending) return;
  if (tab === "wheel" && state.activeTab !== tab) useNextVersion(state, "wheel");
  if (GAME_IDS.includes(tab)) state.support.game = tab;
  state.activeTab = tab;
  if (GAME_IDS.includes(tab) || tab === "chat") offerRecoveryCard(state.support.game);
  save();
  renderScreen();
}

function renderGames() {
  $("club-balance").textContent = `${state.balance} монет`;
  $("gift-number").textContent = GAME_IDS.map(id => state.digits[id] ?? "?").join(" ");
  $("gift-number-label").textContent = isFreePlay(state) ? VIP_CHAT.cycleLabel(state.cycle) : "Номер подарка";
  $("hub-progress").hidden = isVip(state);
  const list = $("challenge-list");
  if (!list.children.length) list.append(...GAME_IDS.map(id => {
    const tile = button("", `challenge-tile tile-${id}`, () => selectTab(id));
    const art = document.createElement("span");
    art.className = "tile-art";
    art.setAttribute("aria-hidden", "true");
    const icon = new Image();
    icon.src = `assets/images/games/${GAME_ART[id]}`;
    icon.alt = "";
    art.append(icon);
    const title = document.createElement("span");
    title.className = "tile-title";
    title.textContent = GAME_NAMES[id];
    const badge = document.createElement("span");
    badge.className = "tile-complete";
    badge.textContent = "✓";
    badge.setAttribute("aria-hidden", "true");
    tile.append(art, title, badge);
    return tile;
  }));
  GAME_IDS.forEach((id, index) => {
    const tile = list.children[index];
    const done = id in state.digits;
    tile.children[2].hidden = !done;
    tile.setAttribute("aria-label", done ? `${GAME_NAMES[id]}. Цифра получена` : GAME_NAMES[id]);
  });
  $("lost-card").hidden = state.cardActivated;
  $("open-topup").hidden = state.global.current > 1 || (state.cardActivated && !state.recoveryCards.some(card => !card.redeemed));
  $("open-adblock").hidden = !canInstallAdblock();
  $("return-with-number").hidden = isVip(state) || !giftNumber() || state.numberSent;
}

function renderChallenge(id) {
  if (state.activeTab !== id) return;
  renderRoundNavigation();
  renderChatBadge();
  renderRecoveryCard(id);
  renderAchievementUI(false);
  $("challenge").dataset.game = id;
  $("challenge").setAttribute("aria-label", GAME_NAMES[id]);
  $("challenge-title").textContent = GAME_NAMES[id];
  $("challenge-title").hidden = true;
  renderAttempts($("challenge-attempts"), id, state[id].attempts);
  $("challenge-balance").textContent = `${state.balance} монет`;
  renderSupportShortcut();
  const play = $("challenge-play");
  const result = $("challenge-result");
  const round = state[id].round;
  result.dataset.outcome = id === "scratch" ? round?.settledOutcome ?? (round?.result ? round.outcome : "") :
    round?.endAt ? "" : round?.outcome ?? "";
  let previousResult = round?.result ?? "";
  if (id === "slot") {
    if (round?.endAt) previousResult = SLOT_TEXT.SPINNING_LINE;
    else if (previousResult === CONTENT.TEXTS.LOSE_MIN) previousResult = CONTENT.RESULT_LINES.slot.lose[0];
  }
  if (id === "boxes" && previousResult === "Приз — носок. Второй числится в розыске.") {
    previousResult = CONTENT.RESULT_LINES.boxes.bonus[0];
  }
  $("challenge-result").textContent = !state.cardActivated
    ? NAVIGATION_TEXT.NO_CARD
    : id === "scratch" && round && !round.result
      ? NAVIGATION_TEXT.SCRATCH_ALL
      : previousResult || (state.balance < minimumCost(id) ? NAVIGATION_TEXT.NO_COINS : "");
  if (id === "boxes") {
    if (round?.choosing) result.textContent = NAVIGATION_TEXT.CHOOSE_BOX(round.amount);
    else if (!result.textContent) result.textContent = NAVIGATION_TEXT.START_BOXES;
  }
  if (id === "scratch" && !result.textContent) {
    result.textContent = round ? NAVIGATION_TEXT.SCRATCH_ALL : NAVIGATION_TEXT.BUY_TICKET;
  }
  if (id === "slot") {
    const line = result.textContent || SLOT_TEXT.CHOOSE_STAKE;
    result.textContent = line.startsWith("Валера:") ? line : "Валера: " + line;
    renderSlot(play, round);
  }
  if (id === "boxes") renderBoxes(play, round);
  if (id === "scratch") {
    renderScratch(play, round);
    if (state.global.current === 1) showScratchLicense();
  }
}

export { renderScreen, selectTab, showGameWelcome, renderChallenge };
