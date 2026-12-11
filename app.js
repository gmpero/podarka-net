"use strict";

const $ = (id) => document.getElementById(id);
const pick = (items) => items[Math.floor(Math.random() * items.length)];
const fullTurn = 360;
const sectorAngle = fullTurn / CONFIG.WHEEL_SECTORS.length;
const normalize = (degrees) => ((degrees % fullTurn) + fullTurn) % fullTurn;
const positionFor = (sector) => normalize(-sector * sectorAngle);
const startPosition = positionFor(CONFIG.WHEEL_SECTORS.indexOf("jackpot"));
const stakes = [
  { id: "min", label: String(CONFIG.MIN_STAKE), amount: () => CONFIG.MIN_STAKE },
  { id: "mid", label: String(CONFIG.MID_STAKE), amount: () => CONFIG.MID_STAKE },
  { id: "all", label: "Всё", amount: () => state.balance }
];

function newGame() {
  const seed = pick(CONFIG.CAPTCHA_SEEDS);
  return {
    currentScreen: "captcha", captchaDone: false, seed, draft: seed,
    rulesShown: 1, balance: 0, ...newChallengeProgress(),
    spinCount: 0, jackpotDone: false, chatStep: 0, activeTab: "chat",
    gameWelcomesShown: {}, stake: "min", position: startPosition,
    pendingSpin: null, replyAt: null, nextPhraseAt: null, result: null
  };
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG.STORAGE_KEY));
    if (saved && CONFIG.CAPTCHA_SEEDS.includes(saved.seed)) {
      if (saved.challengeProgress) {
        saved.gameWelcomesShown ??= saved.modalShown ? { wheel: true } : {};
        return updatePrizeAttempts(saved);
      }
      // Legacy wheel wins had no gift number. Preserve captcha and the shared intro.
      const introLimit = CONFIG.CHAT_SCRIPT_NO_JACKPOT.length - 1;
      return {
        ...newGame(), seed: saved.seed, draft: saved.draft, rulesShown: saved.rulesShown,
        captchaDone: saved.captchaDone, currentScreen: saved.currentScreen,
        chatStep: saved.jackpotDone ? introLimit : Math.min(saved.chatStep, introLimit),
        stake: saved.stake
      };
    }
  } catch {
    // A blocked storage provider or unreadable save still permits a new game.
  }
  return newGame();
}

let state = load();
let spinAnimations = [];
let spinTimeout;
let replyTimeout;

const soundStorageKey = `${CONFIG.STORAGE_KEY}:sound`;
let musicEnabled = true;
let effectsEnabled = true;
try {
  const fallback = localStorage.getItem(soundStorageKey) ?? "on";
  musicEnabled = (localStorage.getItem(`${soundStorageKey}:music`) ?? fallback) !== "off";
  effectsEnabled = (localStorage.getItem(`${soundStorageKey}:effects`) ?? fallback) !== "off";
} catch {
  // Sound can still be switched off for the current session.
}

const music = new Audio("assets/club-stride-dynamic.wav");
music.loop = true;
const wheelSound = new Audio("assets/wheel-spin.wav");
const slotSound = new Audio("assets/slot-spin.wav");
slotSound.volume = .6;
const scratchSound = new Audio("assets/scratch-foil.wav");
scratchSound.volume = .4;
const giftSound = new Audio("assets/gift-open.wav");
giftSound.volume = .65;
const victorySound = new Audio("assets/victory.wav");
victorySound.volume = .65;
wheelSound.preload = "auto";
const wheelSoundDuration = 5;

function playAudio(track) {
  // A browser may require a user gesture before granting audio playback.
  track.play().catch(() => {});
}

function playWheelSound() {
  const pending = state.pendingSpin;
  if (!effectsEnabled || !pending || !wheelSound.paused) return;
  const remaining = pending.endAt - Date.now();
  if (remaining <= 0) return;
  const rate = wheelSoundDuration * 1000 / CONFIG.SPIN_DURATION_MS;
  wheelSound.playbackRate = rate;
  wheelSound.currentTime = Math.max(0, wheelSoundDuration - remaining * rate / 1000);
  playAudio(wheelSound);
}

function startAudio() {
  if (musicEnabled && music.paused) playAudio(music);
  playWheelSound();
}

function renderSoundToggle() {
  $("sound-toggle").textContent = musicEnabled || effectsEnabled ? "🔊" : "🔇";
  $("music-enabled").checked = musicEnabled;
  $("effects-enabled").checked = effectsEnabled;
}

function updateSoundSettings() {
  musicEnabled = $("music-enabled").checked;
  effectsEnabled = $("effects-enabled").checked;
  try {
    localStorage.setItem(`${soundStorageKey}:music`, musicEnabled ? "on" : "off");
    localStorage.setItem(`${soundStorageKey}:effects`, effectsEnabled ? "on" : "off");
  } catch {
    // Keep the in-memory preference when storage is unavailable.
  }
  renderSoundToggle();
  if (!musicEnabled) music.pause();
  if (!effectsEnabled) {
    for (const track of [wheelSound, slotSound, scratchSound, giftSound, victorySound]) track.pause();
  }
  startAudio();
}

function save() {
  try {
    localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Progress remains available for the current session.
  }
}

let victoryTimeout;

function victoryActive() {
  return Boolean(state.victory?.game) && state.victory.until > Date.now();
}

function stopVictoryDisplay() {
  clearTimeout(victoryTimeout);
  $("victory").hidden = true;

}

function showVictory(withSound = false) {
  stopVictoryDisplay();
  if (!victoryActive()) return;
  const remaining = state.victory.until - Date.now();
  if ($("startup-loader").hidden) {
    $("victory-digit").textContent = state.digits[state.victory.game];
    $("victory").hidden = false;
  }
  if (withSound && effectsEnabled && $("startup-loader").hidden) {
    victorySound.currentTime = 0;
    playAudio(victorySound);
  }
  victoryTimeout = setTimeout(() => {
    stopVictoryDisplay();
    delete state.victory;
    save();
    renderScreen();
  }, remaining);
}

function celebrateJackpot(game) {
  state.victory = { until: Date.now() + 3000, jackpot: true, game };
  showVictory(true);
}

const rules = [
  [`От ${CONFIG.CAPTCHA_MIN_LENGTH} до ${CONFIG.CAPTCHA_MAX_LENGTH} символов`, (text) => {
    const length = [...text].length;
    return length >= CONFIG.CAPTCHA_MIN_LENGTH && length <= CONFIG.CAPTCHA_MAX_LENGTH;
  }],
  ["Есть буква «А»", (text) => /а/iu.test(text)],
  ["Чётное число символов", (text) => [...text].length % 2 === 0],
  ["Есть цифра", (text) => /\d/u.test(text)],
  [`Сумма цифр равна ${CONFIG.CAPTCHA_DIGIT_SUM}`, (text) =>
    (text.match(/\d/gu) || []).reduce((sum, digit) => sum + Number(digit), 0) === CONFIG.CAPTCHA_DIGIT_SUM],
  ["Есть заглавная буква после первого символа", (text) => /\p{Lu}/u.test([...text].slice(1).join(""))],
  ["Нет слова «пароль»", (text) => !/пароль/iu.test(text)]
];

function renderRules(passed = 0, failed = -1) {
  $("rules").replaceChildren(...rules.slice(0, state.rulesShown).map(([label], index) => {
    const item = document.createElement("li");
    item.textContent = `${index + 1}. ${label}`;
    if (index < passed) item.className = "passed";
    if (index === failed) item.className = "failed";
    return item;
  }));
}

function initCaptcha() {
  $("seed").textContent = state.seed;
  $("captcha-input").value = state.draft;
  $("captcha-input").removeAttribute("aria-invalid");
  $("captcha-error").textContent = "";
  const checked = rules.slice(0, state.rulesShown - 1);
  const firstFailure = checked.findIndex(([, check]) => !check(state.draft));
  const passed = firstFailure === -1 ? checked.length : firstFailure;
  renderRules(state.draft.startsWith(state.seed) ? passed : 0);
}

$("captcha-input").addEventListener("input", (event) => {
  state.draft = event.target.value;
  save();
});

$("captcha-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = $("captcha-input");
  const password = input.value;
  const hasSeed = password.startsWith(state.seed);
  const failed = rules.slice(0, state.rulesShown).findIndex(([, check]) => !check(password));
  if (!hasSeed || failed !== -1) {
    const message = hasSeed ? rules[failed][0] : `Начни с заготовки «${state.seed}».`;
    input.setAttribute("aria-invalid", "true");
    $("captcha-error").textContent = message;
    renderRules(hasSeed ? failed : 0, hasSeed ? failed : -1);
    return;
  }
  input.removeAttribute("aria-invalid");
  $("captcha-error").textContent = "";
  const passed = state.rulesShown;

  if (passed === rules.length) {
    state.captchaDone = true;
    state.currentScreen = "cabinet";
    save();
    renderScreen();
    $("composer").querySelector("button")?.focus();
    return;
  }

  state.rulesShown += 1;
  save();
  renderRules(passed);
});

function chatScript() {
  const intro = CONFIG.CHAT_SCRIPT_NO_JACKPOT;
  const number = giftNumber();
  if (!number) return intro;
  const [first, ...rest] = CONFIG.CHAT_SCRIPT_WITH_JACKPOT;
  return [...intro, { ...first, userText: number }, ...rest];
}

function message(type, text, typing = false) {
  const row = document.createElement("div");
  row.className = `message ${type}${typing ? " typing" : ""}`;
  const bubble = document.createElement("p");
  bubble.className = "bubble";
  bubble.textContent = text;
  bubble.setAttribute("aria-label", `${type === "bot" ? "Поддержка" : "Вы"}. ${text}`);
  if (type === "bot") {
    const avatar = new Image();
    avatar.src = "assets/avatar-bot.png";
    avatar.alt = "";
    row.append(avatar);
  }
  row.append(bubble);
  return row;
}

function button(label, className, action) {
  const element = document.createElement("button");
  element.type = "button";
  element.className = className;
  element.textContent = label;
  element.addEventListener("click", action);
  return element;
}

function renderChat() {
  const script = chatScript();
  const log = $("chat-log");
  const composer = $("composer");
  const rows = [message("bot", CONFIG.TEXTS.CHAT_GREETING)];
  const canGivePassword = state.numberSent && state.chatStep >= CONFIG.CHAT_SCRIPT_NO_JACKPOT.length + CONFIG.CHAT_MIN_MESSAGES_BEFORE_PASSWORD;
  for (let index = 0; index <= state.chatStep; index++) {
    for (const request of state.support.messages.filter(entry => entry.chatStep === index)) {
      rows.push(message("user", request.userText), message("bot", request.botReply));
    }
    if (index === state.chatStep) break;
    const entry = script[index];
    rows.push(message("user", entry.userText), message("bot", entry.botReply));
    if (entry.action === "givePassword" && canGivePassword) {
      rows.push(message("bot", CONFIG.TEXTS.FINAL.replace("[PASSWORD]", () => CONFIG.ARCHIVE_PASSWORD)));
    }
  }
  const current = state.support.pending ?? script[state.chatStep];
  if (current && state.replyAt !== null) {
    rows.push(message("user", current.userText), message("bot", "Печатает…", true));
  }
  log.replaceChildren(...rows);

  const lastAction = script[state.chatStep - 1]?.action;
  const support = $("support-request");
  const request = supportRequest();
  support.hidden = !request || state.replyAt !== null || state.nextPhraseAt !== null;
  support.textContent = request?.userText ?? "";
  if (lastAction === "givePassword" && canGivePassword) {
    const completed = document.createElement("p");
    completed.className = "completed";
    completed.textContent = "Квест пройден 🎄";
    composer.replaceChildren(completed);
  } else if (current) {
    const waiting = state.replyAt !== null || state.nextPhraseAt !== null;
    const phrase = button(waiting ? "" : current.userText, "phrase", sendMessage);
    if (waiting) phrase.setAttribute("aria-label", "Ожидание следующей фразы");
    const send = button("➤", "button green send", sendMessage);
    send.setAttribute("aria-label", "Отправить");
    phrase.disabled = send.disabled = waiting;
    composer.replaceChildren(phrase, send);
  } else {
    composer.replaceChildren();
  }
  log.scrollTop = log.scrollHeight;
}

function sendMessage() {
  if (state.replyAt !== null || state.nextPhraseAt !== null) return;
  const entry = chatScript()[state.chatStep];
  if (!entry) return;
  if (state.chatStep === CONFIG.CHAT_SCRIPT_NO_JACKPOT.length) {
    state.numberSent = true;
  }

  startReply();
}

function sendSupportRequest() {
  if (state.replyAt !== null || state.nextPhraseAt !== null) return;
  const request = supportRequest();
  if (!request) return;
  if (request.recoveryHint) state.recoveryHintUsed = true;
  if (request.welcomeHint) state.welcomeHintUsed = true;
  state.support.pending = { ...request, chatStep: state.chatStep };
  startReply();
}

function startReply() {
  state.replyAt = Date.now() + CONFIG.CHAT_TYPING_DELAY_MS;
  save();
  renderChat();
  scheduleReply();
}

function finishReply() {
  if (state.replyAt === null) return;
  clearTimeout(replyTimeout);
  if (state.support.pending) {
    const request = state.support.pending;
    state.balance += request.coins;
    if (request.recovery) state.recoveryReplies++;
    state.support.messages.push(request);
    state.support.pending = null;
  } else {
    if (chatScript()[state.chatStep]?.action === "unlockGames") state.gamesUnlocked = true;
    state.chatStep += 1;
  }
  const needsPhrase = chatScript()[state.chatStep] || state.gamesUnlocked;
  state.nextPhraseAt = needsPhrase ? Date.now() + CONFIG.CHAT_TYPING_DELAY_MS : null;
  state.replyAt = null;
  save();
  renderScreen();
  scheduleReply();
}

function scheduleReply() {
  clearTimeout(replyTimeout);
  const deadline = state.replyAt ?? state.nextPhraseAt;
  if (deadline === null) return;
  const remaining = deadline - Date.now();
  if (remaining > 0) {
    replyTimeout = setTimeout(scheduleReply, remaining);
  } else if (state.replyAt !== null) {
    finishReply();
  } else {
    state.nextPhraseAt = null;
    save();
    if (state.activeTab === "chat") renderChat();
  }
}

function renderWheel() {
  const running = state.pendingSpin !== null;
  const selected = stakes.find((option) => option.id === state.stake);
  $("balance").textContent = state.balance;
  renderAttempts($("attempts"), "wheel", state.pendingSpin?.number ?? state.spinCount);
  $("wheel-help").hidden = state.cardActivated && state.balance >= CONFIG.MIN_STAKE;
  for (const [index, element] of [...$("stakes").children].entries()) {
    const option = stakes[index];
    element.setAttribute("aria-pressed", String(option.id === state.stake));
    element.disabled = running || !canPlay(option.amount());
  }
  $("spin").disabled = running || !canPlay(selected.amount());
  const label = state.jackpotDone ? CONFIG.POST_JACKPOT_SPIN_LABEL : CONFIG.SPIN_BUTTON_LABELS[state.spinCount];
  $("spin").textContent = running ? "Колесо крутится…" : `${label} · ${selected.amount()} монет`;
  const resultText = running ? "Ждём остановки колеса" : state.result?.text ?? (!state.cardActivated ? "Сначала активируйте бонусную карту." : "Выберите ставку и крутите колесо");
  if ($("result").textContent !== resultText) $("result").textContent = resultText;
  $("result").dataset.outcome = running ? "" : state.result?.outcome ?? "";
}

function rollOutcome(spinNumber, stakeId) {
  if (isPrizeAttempt("wheel", spinNumber)) return stakeId === "all" ? "jackpot" : "lose";

  if ("wheel" in state.digits) return postPrizeWin() ? "win" : "lose";
  const roll = Math.random();
  if (stakeId === "min" && roll < CONFIG.BONUS_CHANCE_MIN) return "bonus";
  const chance = { min: CONFIG.WIN_CHANCE_MIN, mid: CONFIG.WIN_CHANCE_MID, all: CONFIG.WIN_CHANCE_ALL }[stakeId];
  return roll < chance ? "win" : "lose";
}

function resultText(outcome, stakeId, amount, attempt) {
  const texts = CONFIG.TEXTS;
  const lines = CONFIG.RESULT_LINES.wheel[outcome];
  if (outcome === "jackpot") return pick([...lines, ...texts.JACKPOT]);
  const special = specialResultLine("wheel", attempt);
  if (outcome === "win") return `+${Math.floor(amount * CONFIG.WIN_MULTIPLIER)} монет. ${special ?? pick(lines)}`;
  if (outcome === "bonus") return `+${CONFIG.BONUS_COINS} монета. ${pick(lines)}`;
  const classic = state.jackpotDone ? texts.AFTER_JACKPOT
    : stakeId === "all" ? texts.LOSE_ALL
    : [stakeId === "mid" ? texts.LOSE_MID : texts.LOSE_MIN];
  return special ?? pick([...lines, ...classic]);
}

const wheelJackpotHints = [
  "Почти джекпот. Колесо даже задумалось.",
  "Почти джекпот. А вы точно всё делаете правильно?",
  "Опять рядом. Может, колесо ждёт от вас чего-то другого?",
  "Джекпот опять помахал вам из соседнего сектора.",
  "Кажется, тут пора что-то поменять.",
  "Если вам ещё не надоело, может, поменять ставку?"
];

function spin() {
  if (state.pendingSpin) return;
  const option = stakes.find((item) => item.id === state.stake);
  const amount = option.amount();
  if (!canPlay(amount)) return;

  const number = state.spinCount + 1;
  const outcome = rollOutcome(number, option.id);
  const sectors = CONFIG.WHEEL_SECTORS.flatMap((kind, index) => kind === outcome ? [index] : []);
  const almostJackpot = option.id !== "all" && isPrizeAttempt("wheel", number);
  const nearMiss = almostJackpot || takeNearMiss("wheel", number, outcome);
  let text;
  const hintIndex = state.wheelJackpotHintIndex ?? 0;
  if (almostJackpot && hintIndex < wheelJackpotHints.length) {
    text = wheelJackpotHints[hintIndex];
    state.wheelJackpotHintIndex = hintIndex + 1;
  } else {
    text = resultText(outcome, option.id, amount, number);
  }
  const position = nearMiss ? normalize(startPosition + sectorAngle * .59) : positionFor(pick(sectors));
  state.balance -= amount;
  // Store the debit, outcome and deadline together so a reload cannot reroll a stake.
  state.pendingSpin = {
    amount, number, outcome, position, nearMiss, allIn: option.id === "all", endAt: Date.now() + CONFIG.SPIN_DURATION_MS,
    text
  };
  save();
  renderWheel();
  resumeSpin();
  playWheelSound();
}

function finishSpin() {
  const pending = state.pendingSpin;
  if (!pending) return;
  clearTimeout(spinTimeout);
  wheelSound.pause();
  const { amount, number, outcome, position, text } = pending;
  if (outcome === "win") state.balance += Math.floor(amount * CONFIG.WIN_MULTIPLIER);
  if (outcome === "bonus") state.balance += CONFIG.BONUS_COINS;
  if (outcome === "jackpot") {
    state.balance += amount;
    state.jackpotDone = true;
    awardDigit("wheel");
    state.nearMissAt ??= {};
    state.nearMissAt.wheel = number + pick([3, 4]);
  }
  state.spinCount = number;
  state.position = position;
  state.result = { outcome, text: outcome === "jackpot" ? `${text} Вторая цифра: ${state.digits.wheel}. Ставка возвращена.` : text };
  state.pendingSpin = null;
  if (outcome === "jackpot") celebrateJackpot("wheel");
  if (outcome === "lose" && pending.allIn) handleAllInLoss();
  save();

  setWheelPosition(position);
  const arrow = $("arrow");
  arrow.classList.remove("bounce");
  void arrow.offsetWidth;
  arrow.classList.add("bounce");
  renderScreen();
}

function setWheelPosition(position) {
  for (const animation of spinAnimations) animation.cancel();
  spinAnimations = [];
  const disk = $("disk");
  disk.style.transform = `rotate(${position}deg)`;
  for (const icon of disk.querySelectorAll(".wheel-icon")) {
    icon.style.transform = `rotate(${-position}deg)`;
  }
}

function resumeSpin() {
  const pending = state.pendingSpin;
  if (!pending) return;
  const remaining = pending.endAt - Date.now();
  if (remaining <= 0) {
    finishSpin();
    return;
  }
  const start = state.position;
  const end = start + CONFIG.WHEEL_TURNS * fullTurn + normalize(pending.position - start);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const disk = $("disk");
    const timeline = { duration: CONFIG.SPIN_DURATION_MS, easing: "cubic-bezier(.1,.7,.15,1)", fill: "forwards" };
    const animateRotation = (element, direction) => {
      const rotate = angle => ({ transform: `rotate(${direction * angle}deg)` });
      if (!pending.nearMiss) return element.animate([rotate(start), rotate(end)], timeline);
      const jackpot = end - sectorAngle * .59;
      return element.animate([
        { ...rotate(start), easing: timeline.easing },
        { ...rotate(jackpot), offset: .73, easing: "cubic-bezier(.42,0,.28,1)" },
        rotate(end)
      ], { ...timeline, easing: "linear" });
    };
    spinAnimations = [animateRotation(disk, 1)];
    for (const icon of disk.querySelectorAll(".wheel-icon")) {
      spinAnimations.push(animateRotation(icon, -1));
    }
    const elapsed = Math.max(0, CONFIG.SPIN_DURATION_MS - remaining);
    for (const animation of spinAnimations) animation.currentTime = elapsed;
  }
  spinTimeout = setTimeout(finishSpin, remaining);
}

function initWheel() {
  const disk = $("disk");
  CONFIG.WHEEL_SECTORS.forEach((kind, index) => {
    const radians = index * sectorAngle * Math.PI / 180;
    const icon = new Image();
    icon.src = `assets/icon-${kind}.png`;
    icon.alt = "";
    icon.className = `wheel-icon ${kind}`;
    icon.style.left = `${50 + 31 * Math.sin(radians)}%`;
    icon.style.top = `${50 - 31 * Math.cos(radians)}%`;
    disk.append(icon);
  });
  $("stakes").replaceChildren(...stakes.map((option) => button(option.label, "button green", () => {
    state.stake = option.id;
    save();
    renderWheel();
  })));
}

function showGameWelcome(tab) {
  const dialog = $("game-welcome");
  if (dialog.open && dialog.dataset.game !== tab) dialog.close();
  const welcome = CONFIG.GAME_WELCOMES[tab];
  if (!welcome || dialog.open || state.gameWelcomesShown[tab] || !$("startup-loader").hidden) return;
  const [title, note, enter] = welcome;
  $("game-welcome-title").textContent = title;
  $("game-welcome-note").textContent = note;
  $("game-welcome-enter").textContent = enter;
  dialog.dataset.game = tab;
  dialog.showModal();
  state.gameWelcomesShown[tab] = true;
  save();
}

function renderScreen() {
  const cabinet = state.currentScreen === "cabinet";
  $("captcha").hidden = cabinet;
  const tab = cabinet && state.gamesUnlocked ? state.activeTab : "chat";
  $("chat").hidden = !cabinet || tab !== "chat";
  $("wheel").hidden = !cabinet || tab !== "wheel";
  $("games").hidden = !cabinet || tab !== "games";
  $("challenge").hidden = !cabinet || !["slot", "boxes", "scratch"].includes(tab);
  $("navigation").hidden = !cabinet || !state.gamesUnlocked;
  renderRecoveryCard(cabinet ? tab : "captcha");
  for (const tab of $("navigation").querySelectorAll("[data-tab]")) {
    if (tab.dataset.tab === state.activeTab || (tab.dataset.tab === "games" && state.activeTab !== "chat")) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  if (!cabinet) {
    showGameWelcome("captcha");
    return;
  }
  if (tab === "chat") renderChat();
  else if (tab === "games") renderGames();
  else if (tab === "wheel") renderWheel();
  else renderChallenge(tab);
  showGameWelcome(tab);
}

function selectTab(tab) {
  if (!state.captchaDone || (tab !== "chat" && !state.gamesUnlocked)) return;
  if (GAME_IDS.includes(tab)) state.support.game = tab;
  state.activeTab = tab;
  save();
  renderScreen();
}

function reset() {
  if (!window.confirm("Сбросить прогресс и начать заново?")) return;
  clearTimeout(spinTimeout);
  wheelSound.pause();
  clearTimeout(replyTimeout);
  $("arrow").classList.remove("bounce");
  cancelChallengeAnimation();
  stopVictoryDisplay();
  victorySound.pause();
  state = newGame();
  initCaptcha();
  setWheelPosition(state.position);
  save();
  renderScreen();
}

for (const tab of $("navigation").querySelectorAll("[data-tab]")) {
  tab.addEventListener("click", () => selectTab(tab.dataset.tab));
}
document.addEventListener("game-visible", () => {
  showVictory();
  if (state.captchaDone && state.gamesUnlocked) showGameWelcome(state.activeTab);
});
$("reset").addEventListener("click", reset);
$("spin").addEventListener("click", spin);
$("support-request").addEventListener("click", sendSupportRequest);
renderSoundToggle();
$("music-enabled").addEventListener("change", updateSoundSettings);
$("effects-enabled").addEventListener("change", updateSoundSettings);
$("sound-settings").addEventListener("keydown", event => {
  if (event.key === "Escape") {
    $("sound-settings").open = false;
    $("sound-toggle").focus();
  }
});
document.querySelector(".game").addEventListener("click", (event) => {
  if (!event.target.closest("#sound-settings")) {
    $("sound-settings").open = false;
    startAudio();
  }
});
$("captcha-input").addEventListener("keydown", startAudio);

initCaptcha();
initWheel();
initChallenges();
setWheelPosition(state.position);
save();
renderScreen();
resumeSpin();
scheduleReply();

document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (state.pendingSpin?.endAt <= Date.now()) finishSpin();
  scheduleReply();
});

document.dispatchEvent(new Event("game-ready"));
