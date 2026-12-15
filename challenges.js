"use strict";

const GAME_NAMES = {
  slot: "Игровой автомат",
  wheel: "Колесо фортуны",
  boxes: "Угадай коробку",
  scratch: "Скретч-карты"
};
const GAME_IDS = Object.keys(GAME_NAMES);
const RECOVERY_CARD_COLORS = {
  gold: "Золотая", red: "Красная", blue: "Голубая", brown: "Коричневая"
};
const RECOVERY_SUPPORT_LINES = [
  "Вы настолько упорны, что мы готовы выделить ещё 1000. Только квартиру не закладывайте, нам её потом негде хранить.",
  "Вот ещё 1000. Бухгалтер попросил записать это как новогоднее чудо.",
  "Перевели 1000. Кнопка «Всё» передаёт вам привет. Можете не отвечать.",
  "Начислили 1000. У отдела поддержки уже есть отдельная папка с вашим именем.",
  "Держите 1000 из фонда «Ну последний-то точно».",
  "Вот 1000. Дед Мороз просил больше не называть это инвестициями."
];
let openRecoveryCard = null;
const GAME_ART = {
  slot: "slot-cabinet.png",
  wheel: "wheel-base.png",
  boxes: "icon-jackpot.png",
  scratch: "icon-win.png"
};
const SYMBOL_NAMES = {
  jackpot: "Подарок", win: "Монеты", bonus: "Бонус", lose: "Носок"
};
const SLOT_SYMBOLS = {
  carrot: "Морковь",
  banana: "Банан",
  "red-bauble": "Красная ёлочная игрушка",
  "green-bauble": "Зелёная ёлочная игрушка",
  bomb: "Бомба"
};
const SLOT_REEL_SYMBOLS = Object.keys(SLOT_SYMBOLS);
const SLOT_WIN_SYMBOLS = SLOT_REEL_SYMBOLS.filter(symbol => symbol !== "bomb");
const SCRATCH_ART_NAMES = { bell: "Колокольчик", candy: "Леденец-трость" };
const SCRATCH_SYMBOLS = ["win", "bonus", "lose", "red-bauble", "green-bauble", ...Object.keys(SCRATCH_ART_NAMES)];
const BOX_LOSS_ITEMS = {
  "broken-bauble": {
    name: "Сломанная ёлочная игрушка",
    lines: [
      "Была круглой до передачи в службу доставки.",
      "Ёлочный шар. Одна сторона уже распакована.",
      "Игрушка целая. Если смотреть строго сзади.",
      "Шар с окошком. Елка просила вид на комнату."
    ]
  },
  mandarin: {
    name: "Огрызок мандарина",
    lines: [
      "Ваш мандарин. Отдел качества попробовал почти весь.",
      "Последние две дольки. Остальные ушли на корпоратив.",
      "Мандарин с пробегом. Предыдущий владелец доволен.",
      "Подарок открыт до вас. Мандарин тоже."
    ]
  },
  receipt: {
    name: "Скомканный чек",
    lines: [
      "О, вам выпал чек. Осталось только его выкинуть.",
      "По чеку подарок был. На этом след теряется.",
      "Чек на память о том, как вы ничего не выиграли.",
      "Сохраните чек. По нему можно вернуть чек."
    ]
  }
};
const BOX_LOSS_SYMBOLS = ["lose", ...Object.keys(BOX_LOSS_ITEMS)];
let challengeTimeout;
let slotAnimation;

function newChallengeProgress() {
  return {
    challengeProgress: true,
    gamesUnlocked: false,
    cardFound: false,
    cardFlipped: false,
    pinSeen: false,
    recoveryCards: [],
    recoverySupport: false,
    recoveryReplies: 0,
    recoveryHintUsed: false,
    welcomeHintUsed: false,
    cardActivated: false,
    numberSent: false,
    digits: {},
    giftDigits: Object.fromEntries(GAME_IDS.map(id => [id, String(Math.floor(Math.random() * 10))])),
    prizeAttempts: Object.fromEntries(GAME_IDS.map(id => [id, prizeAttemptFor(id)])),
    slot: { attempts: 0, stake: "min", round: null },
    boxes: { attempts: 0, round: null },
    scratch: { attempts: 0, round: null },
    support: { game: "wheel", pending: null, messages: [] }
  };
}

function giftNumber() {
  return GAME_IDS.every(id => id in state.digits)
    ? GAME_IDS.map(id => state.digits[id]).join("")
    : null;
}

function prizeAttemptFor(id) {
  const [min, max] = CONFIG.PRIZE_ATTEMPTS[id];
  return min + Math.floor(Math.random() * (max - min + 1));
}

function updatePrizeAttempts(saved) {
  saved.recoveryCards ??= [];
  saved.recoverySupport ??= false;
  saved.recoveryReplies ??= 0;
  saved.recoveryHintUsed ??= saved.support.messages.some(message => message.userText === "Куда делись мои монеты?");
  saved.welcomeHintUsed ??= [saved.support.pending, ...saved.support.messages]
    .some(message => message?.userText === "Где мне искать бонусную карту?");
  const pendingPrizes = {
    wheel: saved.pendingSpin?.outcome === "jackpot",
    slot: saved.slot.round?.outcome === "jackpot",
    scratch: saved.scratch.round?.symbols.includes("jackpot")
  };
  for (const id of GAME_IDS) {
    const [min, max] = CONFIG.PRIZE_ATTEMPTS[id];
    const previous = saved.prizeAttempts[id];
    if (!(id in saved.digits) && !pendingPrizes[id] && (previous < min || previous > max)) {
      saved.prizeAttempts[id] = prizeAttemptFor(id);
    }
  }
  return saved;
}

function postPrizeWin() {
  return Math.random() < CONFIG.POST_PRIZE_WIN_CHANCE;
}

function specialResultLine(id, attempt) {
  const reminder = id in state.digits && (attempt === state.prizeAttempts[id] + 1 || attempt % 10 === 0);
  return CONFIG.MILESTONE_LINES[id][attempt] ?? (reminder ? CONFIG.POST_PRIZE_LINE : null);
}

function isPrizeAttempt(id, attempt) {
  return !(id in state.digits) && attempt >= state.prizeAttempts[id];
}

function awardDigit(id) {
  state.digits[id] ??= state.giftDigits[id];
  return `Цифра №${GAME_IDS.indexOf(id) + 1}: ${state.digits[id]}.`;
}

function challengeResultLine(id, outcome, attempt, payout = 0) {
  const line = specialResultLine(id, attempt) ?? pick(CONFIG.RESULT_LINES[id][outcome]);
  if (outcome === "jackpot") return `${awardDigit(id)} ${line}`;
  if (payout > 0) return `+${payout} монет. ${line}`;
  return line;
}

function minimumCost(id) {
  if (id === "boxes") return CONFIG.BOX_COST;
  if (id === "scratch") return CONFIG.SCRATCH_COST;
  return CONFIG.MIN_STAKE;
}

function canPlay(cost) {
  return state.gamesUnlocked && state.cardActivated && cost > 0 && cost <= state.balance && !victoryActive();
}

function takeNearMiss(game, attempt, outcome) {
  if (outcome !== "lose") return false;
  state.nearMissAt ??= {};
  const due = state.nearMissAt[game] ?? 3;
  if (attempt < due) return false;
  state.nearMissAt[game] = attempt + pick([3, 4]);
  return true;
}

function handleAllInLoss() {
  if (state.recoveryCards.length >= 5) {
    state.recoverySupport = true;
    state.activeTab = "chat";
    return;
  }
  const used = new Set([CONFIG.CARD_PIN, ...state.recoveryCards.map(card => card.pin)]);
  let number = Math.floor(Math.random() * 9000) + 1000;
  while (used.has(String(number))) number = number === 9999 ? 1000 : number + 1;
  state.recoveryCards.push({
    pin: String(number),
    coins: 100 + Math.floor(Math.random() * 901),
    color: pick(Object.keys(RECOVERY_CARD_COLORS)),
    tab: pick(["chat", "games", ...GAME_IDS]),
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

function supportRequest() {
  if (!state.gamesUnlocked) return null;
  if (!state.cardActivated) {
    if (state.welcomeHintUsed) return null;
    return {
      coins: 0,
      welcomeHint: true,
      userText: "Где мне искать бонусную карту?",
      botReply: "Проверьте края панели с испытаниями. Наш сотрудник сказал, что положил карту «под список», и ушёл на обед."
    };
  }
  if (state.balance >= minimumCost(state.support.game) || state.pendingSpin || state.slot.round?.endAt) return null;
  if (state.recoverySupport) {
    return {
      coins: 1000,
      recovery: true,
      userText: "Можно ещё денег?",
      botReply: RECOVERY_SUPPORT_LINES[state.recoveryReplies % RECOVERY_SUPPORT_LINES.length]
    };
  }
  if (state.recoveryCards.some(card => !card.redeemed)) {
    if (state.recoveryHintUsed || state.balance !== 0) return null;
    return {
      coins: 0,
      recoveryHint: true,
      userText: "Куда делись мои монеты?",
      botReply: "После ставки «Всё» ищите цветную карту у края одного из экранов. Она пополнит баланс."
    };
  }
  return {
    coins: CONFIG.SUPPORT_COINS,
    userText: "Не хватает монет на попытку. Поможете?",
    botReply: pick([
      `Начислили ${CONFIG.SUPPORT_COINS} монет. В отчёте записали «найдены под ёлкой».`,
      `Перевели ${CONFIG.SUPPORT_COINS} монет из фонда спасения новогоднего настроения.`
    ])
  };
}

function renderGames() {
  $("club-balance").textContent = `${state.balance} монет`;
  $("gift-number").textContent = GAME_IDS.map(id => state.digits[id] ?? "?").join(" ");
  $("challenge-list").replaceChildren(...GAME_IDS.map(id => {
    const done = id in state.digits;
    const tile = button("", `challenge-tile tile-${id}`, () => selectTab(id));
    const art = document.createElement("span");
    art.className = "tile-art";
    art.setAttribute("aria-hidden", "true");
    const icon = new Image();
    icon.src = `assets/${GAME_ART[id]}`;
    icon.alt = "";
    art.append(icon);
    const title = document.createElement("span");
    title.className = "tile-title";
    title.textContent = GAME_NAMES[id];
    tile.append(art, title);
    if (done) {
      const badge = document.createElement("span");
      badge.className = "tile-complete";
      badge.textContent = "✓";
      badge.setAttribute("aria-hidden", "true");
      tile.append(badge);
      tile.setAttribute("aria-label", `${GAME_NAMES[id]}. Цифра получена`);
    }
    return tile;
  }));
  $("lost-card").hidden = state.cardActivated;
  $("open-topup").hidden = state.cardActivated && !state.recoveryCards.some(card => !card.redeemed);
  $("return-with-number").hidden = !giftNumber() || state.numberSent;
}

function renderCard() {
  const card = $("flip-card");
  const recovery = openRecoveryCard;
  const flipped = recovery?.flipped ?? state.cardFlipped;
  const pin = recovery?.pin ?? CONFIG.CARD_PIN;
  card.dataset.color = recovery?.color ?? "";
  $("card-title").textContent = recovery ? `${RECOVERY_CARD_COLORS[recovery.color]} бонусная карта` : "Бонусная карта клуба";
  const serial = recovery ? String(state.recoveryCards.indexOf(recovery) + 2).padStart(4, "0") : "0001";
  $("club-card-number").textContent = `2026  1225  0000  ${serial}`;
  $("recovery-card-value").hidden = !recovery;
  $("recovery-card-value").textContent = recovery ? `${recovery.coins} монет` : "";
  $("recovery-topup").hidden = !recovery?.pinSeen;
  $("card-front").hidden = flipped;
  $("card-back").hidden = !flipped;
  $("card-back-pin").textContent = flipped ? pin : "";
  $("card-hint").textContent = flipped
    ? "Введите этот PIN при пополнении баланса"
    : "Нажмите на карту, чтобы перевернуть";
  card.setAttribute("aria-label", flipped
    ? `PIN ${pin}. Показать лицевую сторону`
    : "Бонусная карта клуба. Показать PIN на обороте");
}

function initChallenges() {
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
      $("flip-card").animate([{ transform: "rotateY(90deg)" }, { transform: "rotateY(0)" }], 240);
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
    const recovery = state.recoveryCards.find(card => card.pin === pin && card.pinSeen && !card.redeemed);
    const welcome = !state.cardActivated && state.pinSeen && pin === CONFIG.CARD_PIN;
    if (!welcome && !recovery) {
      $("topup-error").textContent = "PIN не принят. Проверьте обратную сторону бонусной карты.";
      return;
    }
    if (recovery) {
      recovery.redeemed = true;
      state.balance += recovery.coins;
    } else {
      state.cardActivated = true;
      state.balance += CONFIG.CARD_COINS;
    }
    save();
    $("topup-dialog").close();
    renderScreen();
    if (state.activeTab === "games" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      $("club-balance").animate([{ transform: "scale(1.12)" }, { transform: "scale(1)" }], 350);
    }
  });
  for (const id of ["return-with-number", "wheel-help", "challenge-help"]) {
    $(id).addEventListener("click", () => selectTab("chat"));
  }
  resumeChallengeAnimation();
}

function symbolIcon(symbol) {
  const img = new Image();
  const prefix = BOX_LOSS_ITEMS[symbol] ? "box" : SCRATCH_ART_NAMES[symbol] ? "scratch" : SLOT_SYMBOLS[symbol] ? "slot" : "icon";
  img.src = `assets/${prefix}-${symbol}.png`;
  img.alt = symbolName(symbol);
  return img;
}

function symbolName(symbol) {
  return BOX_LOSS_ITEMS[symbol]?.name ?? SCRATCH_ART_NAMES[symbol] ?? SLOT_SYMBOLS[symbol] ?? SYMBOL_NAMES[symbol];
}

function renderAttempts(element, id, count) {
  const won = id in state.digits;
  element.textContent = `${count} / ${won ? "🎉" : "?"}`;
  element.setAttribute("aria-label", `Попыток: ${count}. ${won ? "Цифра получена." : "Цифра ещё не получена."}`);
}

function renderChallenge(id) {
  clearInterval(slotAnimation);
  $("challenge").dataset.game = id;
  $("challenge").setAttribute("aria-label", GAME_NAMES[id]);
  $("challenge-title").textContent = GAME_NAMES[id];
  $("challenge-title").hidden = true;
  renderAttempts($("challenge-attempts"), id, state[id].attempts);
  $("challenge-balance").textContent = `${state.balance} монет`;
  const help = $("challenge-help");
  help.hidden = state.cardActivated && state.balance >= minimumCost(id);
  const play = $("challenge-play");
  const result = $("challenge-result");
  const round = state[id].round;
  let previousResult = round?.result ?? "";
  if (id === "slot" && previousResult === CONFIG.TEXTS.LOSE_MIN) {
    previousResult = CONFIG.RESULT_LINES.slot.lose[0];
  }
  if (id === "boxes" && previousResult === "Приз — носок. Второй числится в розыске.") {
    previousResult = CONFIG.RESULT_LINES.boxes.bonus[0];
  }
  $("challenge-result").textContent = !state.cardActivated
    ? "Сначала активируйте бонусную карту."
    : previousResult || (canPlay(minimumCost(id)) ? "" : "Не хватает монет на попытку.");
  if (id === "boxes" && !result.textContent) {
    result.textContent = "Выберите коробку";
  }
  if (id === "scratch" && !result.textContent) {
    result.textContent = round ? "Сотрите фольгу со всех шести окошек" : "Купите билет, чтобы начать";
  }
  if (id === "slot") renderSlot(play, round);
  if (id === "boxes") renderBoxes(play, round);
  if (id === "scratch") renderScratch(play, round);
}

function renderSlot(play, round) {
  const stage = document.createElement("div");
  stage.className = "slot-stage";
  const cabinet = document.createElement("div");
  cabinet.className = "slot-cabinet";
  const cabinetSprite = new Image();
  cabinetSprite.className = "slot-cabinet-sprite";
  cabinetSprite.src = "assets/slot-cabinet.png";
  cabinetSprite.alt = "";
  cabinetSprite.width = 1122;
  cabinetSprite.height = 1402;
  const reels = document.createElement("div");
  reels.className = `slot-reels${round?.endAt ? " spinning" : ""}`;
  const initialSymbols = ["carrot", "banana", "red-bauble"];
  reels.append(...(round?.endAt ? initialSymbols : round?.symbols ?? initialSymbols).map(symbolIcon));
  const options = document.createElement("div");
  options.className = "stakes";
  options.append(...stakes.map(option => {
    const stakeButton = button(option.label, "button green", () => {
      state.slot.stake = option.id;
      save();
      renderChallenge("slot");
    });
    stakeButton.setAttribute("aria-pressed", String(state.slot.stake === option.id));
    stakeButton.disabled = Boolean(round?.endAt) || !canPlay(option.amount());
    return stakeButton;
  }));
  const selected = stakes.find(option => option.id === state.slot.stake);
  const spinButton = button(round?.endAt ? "Автомат крутится…" : `Крутить · ${selected.amount()} монет`, "button gold", spinSlot);
  spinButton.disabled = Boolean(round?.endAt) || !canPlay(selected.amount());
  cabinet.append(cabinetSprite, reels);
  stage.append(cabinet);
  play.replaceChildren(stage, $("challenge-result"), options, spinButton);
  if (round?.endAt) {
    clearInterval(slotAnimation);
    let phase = "";
    const animateNearMiss = round.nearMiss && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const updateReels = () => {
      const remaining = round.endAt - Date.now();
      const nextPhase = !animateNearMiss || remaining > 650 ? "spin" : remaining > 290 ? "almost" : "result";
      if (nextPhase !== "spin" && phase === nextPhase) return;
      const changedToResult = phase === "almost" && nextPhase === "result";
      phase = nextPhase;
      reels.classList.toggle("spinning", phase === "spin");
      if (changedToResult) {
        const changedIndex = round.symbols.findIndex(symbol => symbol !== "jackpot");
        const replacement = symbolIcon(round.symbols[changedIndex]);
        reels.children[changedIndex].replaceWith(replacement);
        replacement.animate(
          [{ transform: "translateY(-52%)", opacity: .4 }, { transform: "translateY(0)", opacity: 1 }],
          { duration: 170, easing: "ease-out" }
        );
        return;
      }
      const symbols = phase === "spin" ? Array.from({ length: 3 }, () => pick(SLOT_REEL_SYMBOLS))
        : phase === "almost" ? ["jackpot", "jackpot", "jackpot"] : round.symbols;
      reels.replaceChildren(...symbols.map(symbolIcon));
    };
    updateReels();
    slotAnimation = setInterval(updateReels, animateNearMiss ? 55 : 110);
  }
}

function spinSlot() {
  const option = stakes.find(stake => stake.id === state.slot.stake);
  const amount = option.amount();
  if (state.slot.round?.endAt || !canPlay(amount)) return;
  state.balance -= amount;
  const attempt = ++state.slot.attempts;
  const chance = "slot" in state.digits ? CONFIG.POST_PRIZE_WIN_CHANCE
    : { min: CONFIG.SLOT_WIN_CHANCE_MIN, mid: CONFIG.WIN_CHANCE_MID, all: CONFIG.WIN_CHANCE_ALL }[option.id];
  const outcome = isPrizeAttempt("slot", attempt) ? "jackpot" : Math.random() < chance ? "win" : "lose";
  const nearMiss = takeNearMiss("slot", attempt, outcome);
  state.slot.round = {
    amount, outcome, nearMiss, allIn: option.id === "all", endAt: Date.now() + (nearMiss ? 1400 : 850),
    symbols: nearMiss ? ["jackpot", "jackpot", pick(SLOT_REEL_SYMBOLS)] : outcome === "lose"
      ? [pick(SLOT_REEL_SYMBOLS), pick(SLOT_REEL_SYMBOLS), pick(SLOT_REEL_SYMBOLS)]
      : Array(3).fill(outcome === "jackpot" ? "jackpot" : pick(SLOT_WIN_SYMBOLS))
  };
  const symbols = state.slot.round.symbols;
  if (nearMiss) {
    const changedIndex = pick([0, 1, 2]);
    [symbols[changedIndex], symbols[2]] = [symbols[2], symbols[changedIndex]];
  }
  if (outcome === "lose" && symbols.every(symbol => symbol === symbols[0])) {
    symbols[2] = pick(SLOT_REEL_SYMBOLS.filter(symbol => symbol !== symbols[0]));
  }
  save();
  if (effectsEnabled) {
    slotSound.currentTime = 0;
    playAudio(slotSound);
  }
  renderChallenge("slot");
  resumeChallengeAnimation();
}

function cancelChallengeAnimation() {
  clearTimeout(challengeTimeout);
  clearInterval(slotAnimation);
  slotSound.pause();
}

function resumeChallengeAnimation() {
  const round = state.slot.round;
  if (!round?.endAt) return;
  challengeTimeout = setTimeout(() => {
    clearInterval(slotAnimation);
    slotSound.pause();
    const payout = round.outcome === "win" ? Math.floor(round.amount * CONFIG.WIN_MULTIPLIER) : 0;
    state.balance += payout;
    round.result = challengeResultLine("slot", round.outcome, state.slot.attempts, payout);
    delete round.endAt;
    if (round.outcome === "jackpot") celebrateJackpot("slot");
    if (round.outcome === "lose" && round.allIn) handleAllInLoss();
    save();
    renderScreen();
  }, Math.max(0, round.endAt - Date.now()));
}

function drawBox(index) {
  if (state.boxes.round || !canPlay(CONFIG.BOX_COST)) return;
  if (effectsEnabled) {
    giftSound.currentTime = 0;
    playAudio(giftSound);
  }
  state.balance -= CONFIG.BOX_COST;
  const attempt = ++state.boxes.attempts;
  const prizes = ["win", "lose", "bonus"];
  const offset = Math.floor(Math.random() * prizes.length);
  const contents = prizes.map((_, i) => prizes[(i + offset) % prizes.length]);
  if (isPrizeAttempt("boxes", attempt)) {
    contents[index] = "jackpot";
  } else if ("boxes" in state.digits) {
    const prize = postPrizeWin() ? "win" : pick(["lose", "bonus"]);
    const prizeIndex = contents.indexOf(prize);
    [contents[index], contents[prizeIndex]] = [contents[prizeIndex], contents[index]];
  }
  const chosen = contents[index];
  const displayed = contents.map(symbol => symbol === "lose" ? pick(BOX_LOSS_SYMBOLS) : symbol);
  const item = BOX_LOSS_ITEMS[displayed[index]];
  const payout = chosen === "win" ? Math.floor(CONFIG.BOX_COST * CONFIG.WIN_MULTIPLIER) : 0;
  state.balance += payout;
  state.boxes.round = {
    contents: displayed,
    index,
    result: item
      ? specialResultLine("boxes", attempt) ?? pick(item.lines)
      : challengeResultLine("boxes", chosen, attempt, payout)
  };
  if (chosen === "jackpot") celebrateJackpot("boxes");
  save();
  renderChallenge("boxes");
}

function renderBoxes(play, round) {
  const stage = document.createElement("div");
  stage.className = "box-stage";
  const boxes = document.createElement("div");
  boxes.className = "box-grid";
  for (let index = 0; index < 3; index++) {
    const box = button("", "gift-box", () => drawBox(index));
    box.setAttribute("aria-label", `Коробка ${index + 1}${round ? `: ${symbolName(round.contents[index])}` : ""}`);
    const body = new Image();
    body.className = "box-body";
    body.src = "assets/gift-box-body.png";
    body.alt = "";
    const glow = document.createElement("span");
    glow.className = "box-glow";
    glow.setAttribute("aria-hidden", "true");
    const lid = new Image();
    lid.className = "box-lid";
    lid.src = "assets/gift-box-lid.png";
    lid.alt = "";
    box.append(body, glow, lid);
    box.disabled = Boolean(round) || !canPlay(CONFIG.BOX_COST);
    if (round) {
      box.classList.add("opened");
      if (index === round.index) box.classList.add("chosen");
      const prize = symbolIcon(round.contents[index]);
      prize.className = "box-prize";
      box.append(prize);
    }
    boxes.append(box);
  }
  const next = button("Следующий раунд", "button gold", () => {
    if (victoryActive()) return;
    state.boxes.round = null;
    save();
    renderChallenge("boxes");
    play.querySelector(".gift-box:not(:disabled)")?.focus({ preventScroll: true });
  });
  next.disabled = !round || victoryActive();
  stage.append(boxes);
  play.replaceChildren(stage, $("challenge-result"), renderFixedCost(CONFIG.BOX_COST), next);
}

function renderFixedCost(amount) {
  const cost = document.createElement("div");
  cost.className = "stakes fixed-cost";
  cost.textContent = `Стоимость попытки · ${amount} монет`;
  return cost;
}

function buyScratch() {
  if ((state.scratch.round && !state.scratch.round.result) || !canPlay(CONFIG.SCRATCH_COST)) return;
  state.balance -= CONFIG.SCRATCH_COST;
  const attempt = ++state.scratch.attempts;
  state.scratch.round = { symbols: scratchSymbols(attempt), revealed: [], result: "" };
  save();
  renderChallenge("scratch");
}

function scratchSymbols(attempt) {
  const regular = SCRATCH_SYMBOLS;
  const symbols = Array.from({ length: 6 }, () => pick(regular));
  if (isPrizeAttempt("scratch", attempt)) {
    for (let count = 0; count < 3; count++) {
      const available = symbols.flatMap((symbol, index) => symbol !== "jackpot" ? [index] : []);
      symbols[pick(available)] = "jackpot";
    }
    return symbols;
  }
  const win = "scratch" in state.digits ? postPrizeWin() : Math.random() < CONFIG.SCRATCH_WIN_CHANCE;
  if (win) symbols.fill(pick(regular), 0, 3);
  else {
    const pool = [...regular, ...regular];
    return symbols.map(() => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  for (let index = symbols.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [symbols[index], symbols[other]] = [symbols[other], symbols[index]];
  }
  return symbols;
}

function revealScratch(index, cell) {
  const round = state.scratch.round;
  if (!round || round.revealed.includes(index)) return;
  round.revealed.push(index);
  cell.querySelector("canvas")?.remove();
  cell.setAttribute("aria-label", symbolName(round.symbols[index]));
  if (round.revealed.length === round.symbols.length) {
    const count = symbol => round.symbols.filter(item => item === symbol).length;
    if (count("jackpot") >= 3) {
      round.result = challengeResultLine("scratch", "jackpot", state.scratch.attempts);
      celebrateJackpot("scratch");
    } else if (SCRATCH_SYMBOLS.some(symbol => count(symbol) >= 3)) {
      const payout = Math.floor(CONFIG.SCRATCH_COST * CONFIG.WIN_MULTIPLIER);
      state.balance += payout;
      round.result = challengeResultLine("scratch", "win", state.scratch.attempts, payout);
    } else {
      round.result = challengeResultLine("scratch", "lose", state.scratch.attempts);
    }
    $("challenge-result").textContent = round.result;
    renderAttempts($("challenge-attempts"), "scratch", state.scratch.attempts);
    $("challenge-balance").textContent = `${state.balance} монет`;
    $("challenge-help").hidden = state.balance >= CONFIG.SCRATCH_COST;
    const buy = $("buy-scratch");
    buy.disabled = !canPlay(CONFIG.SCRATCH_COST);
    buy.textContent = "Следующая карта";
  }
  save();
}

function renderScratch(play, round) {
  const stage = document.createElement("div");
  stage.className = "scratch-stage";
  const buy = button(round?.result ? "Следующая карта" : "Купить карту", "button gold", buyScratch);
  buy.id = "buy-scratch";
  buy.disabled = Boolean(round && !round.result) || !canPlay(CONFIG.SCRATCH_COST);
  const grid = document.createElement("div");
  grid.className = "scratch-grid";
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", "Окошки скретч-карты");
  for (let index = 0; index < 6; index++) {
    const symbol = round?.symbols[index];
    const revealed = round?.revealed.includes(index);
    const cell = button("", "scratch-cell", event => {
      if (event.detail === 0) revealScratch(index, cell);
    });
    cell.dataset.index = index;
    cell.disabled = !round;
    cell.setAttribute("aria-label", revealed ? symbolName(symbol) : `Стереть ячейку ${index + 1}`);
    if (symbol) {
      const icon = symbolIcon(symbol);
      icon.alt = "";
      cell.append(icon);
    }
    if (!revealed) cell.append(scratchFoil());
    grid.append(cell);
  }
  bindScratchGesture(grid);
  stage.append(grid);
  play.replaceChildren(stage, $("challenge-result"), renderFixedCost(CONFIG.SCRATCH_COST), buy);
}

function scratchFoil() {
  const foil = document.createElement("canvas");
  foil.width = 120;
  foil.height = 60;
  foil.setAttribute("aria-hidden", "true");
  const context = foil.getContext("2d", { willReadFrequently: true });
  const metal = context.createLinearGradient(0, 0, 120, 60);
  metal.addColorStop(0, "#9c8baa");
  metal.addColorStop(.37, "#ede4f2");
  metal.addColorStop(.55, "#b2a1c0");
  metal.addColorStop(1, "#e6d9ef");
  context.fillStyle = metal;
  context.fillRect(0, 0, 120, 60);
  context.strokeStyle = "#ffffff33";
  for (let x = -60; x < 120; x += 7) {
    context.beginPath();
    context.moveTo(x, 60);
    context.lineTo(x + 60, 0);
    context.stroke();
  }
  context.globalCompositeOperation = "destination-out";
  return foil;
}

function bindScratchGesture(grid) {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let lastFeedback = -Infinity;
  let pointerId;
  let previous;
  function scratchFeedback(cell, x, y) {
    const now = performance.now();
    if (now - lastFeedback < 95) return;
    lastFeedback = now;
    if (effectsEnabled && scratchSound.paused) playAudio(scratchSound);
    if (reducedMotion.matches) return;
    const bounds = cell.getBoundingClientRect();
    const flake = document.createElement("span");
    flake.className = "scratch-flake";
    flake.style.left = `${x - bounds.left}px`;
    flake.style.top = `${y - bounds.top}px`;
    cell.append(flake);
    flake.animate(
      [{ opacity: 1 }, { transform: "translate(9px, -10px) rotate(120deg)", opacity: 0 }],
      210
    ).onfinish = () => flake.remove();
  }
  function scratchTo(x, y) {
    const dx = x - previous.x;
    const dy = y - previous.y;
    const samples = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 7));
    const dirty = new Map();
    for (let sample = 1; sample <= samples; sample++) {
      const px = previous.x + dx * sample / samples;
      const py = previous.y + dy * sample / samples;
      const cell = document.elementFromPoint(px, py)?.closest(".scratch-cell");
      if (!cell || cell.disabled || !grid.contains(cell)) continue;
      const foil = cell.querySelector("canvas");
      if (!foil) continue;
      const bounds = foil.getBoundingClientRect();
      const context = foil.getContext("2d");
      context.beginPath();
      context.ellipse(
        (px - bounds.left) * foil.width / bounds.width,
        (py - bounds.top) * foil.height / bounds.height,
        foil.width * 12 / bounds.width,
        foil.height * 12 / bounds.height,
        0, 0, Math.PI * 2
      );
      context.fill();
      if (dx !== 0 || dy !== 0) scratchFeedback(cell, px, py);
      dirty.set(cell, foil);
    }
    for (const [cell, foil] of dirty) {
      const { data } = foil.getContext("2d").getImageData(0, 0, foil.width, foil.height);
      let erased = 0;
      for (let alpha = 3; alpha < data.length; alpha += 4) {
        if (data[alpha] < 64) erased++;
      }
      if (erased >= foil.width * foil.height * .6) revealScratch(Number(cell.dataset.index), cell);
    }
    previous = { x, y };
  }
  grid.addEventListener("pointerdown", event => {
    if (pointerId !== undefined || event.button !== 0 || !event.target.closest(".scratch-cell:not(:disabled)")) return;
    pointerId = event.pointerId;
    grid.setPointerCapture(pointerId);
    previous = { x: event.clientX, y: event.clientY };
    scratchTo(previous.x, previous.y);
  });
  grid.addEventListener("pointermove", event => {
    if (event.pointerId !== pointerId) return;
    scratchTo(event.clientX, event.clientY);
  });
  grid.addEventListener("lostpointercapture", () => { pointerId = undefined; });
}
