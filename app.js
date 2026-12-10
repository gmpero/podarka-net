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
    rulesShown: 1, balance: CONFIG.START_BALANCE, lastTick: Date.now(),
    spinCount: 0, jackpotDone: false, chatStep: 0, activeTab: "chat",
    modalShown: false, stake: "min", position: startPosition,
    pendingSpin: null, replyAt: null, nextPhraseAt: null, result: null
  };
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG.STORAGE_KEY));
    if (saved && CONFIG.CAPTCHA_SEEDS.includes(saved.seed)) {
      return { ...newGame(), ...saved };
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
let soundEnabled = true;
try {
  soundEnabled = localStorage.getItem(soundStorageKey) !== "off";
} catch {
  // Sound can still be switched off for the current session.
}

const music = new Audio("assets/holiday-loop.wav");
music.loop = true;
const wheelSound = new Audio("assets/wheel-spin.wav");
wheelSound.preload = "auto";
const wheelSoundDuration = 5;

function playAudio(track) {
  // A browser may require a user gesture before granting audio playback.
  track.play().catch(() => {});
}

function playWheelSound() {
  const pending = state.pendingSpin;
  if (!soundEnabled || !pending || !wheelSound.paused) return;
  const remaining = pending.endAt - Date.now();
  if (remaining <= 0) return;
  const rate = wheelSoundDuration * 1000 / CONFIG.SPIN_DURATION_MS;
  wheelSound.playbackRate = rate;
  wheelSound.currentTime = Math.max(0, wheelSoundDuration - remaining * rate / 1000);
  playAudio(wheelSound);
}

function startAudio() {
  if (!soundEnabled) return;
  if (music.paused) playAudio(music);
  playWheelSound();
}

function renderSoundToggle() {
  const toggle = $("sound-toggle");
  toggle.textContent = soundEnabled ? "🔊" : "🔇";
  toggle.title = soundEnabled ? "Выключить звук" : "Включить звук";
  toggle.setAttribute("aria-pressed", String(soundEnabled));
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  try {
    localStorage.setItem(soundStorageKey, soundEnabled ? "on" : "off");
  } catch {
    // Keep the in-memory preference when storage is unavailable.
  }
  renderSoundToggle();
  if (soundEnabled) {
    startAudio();
  } else {
    music.pause();
    wheelSound.pause();
  }
}

function save() {
  try {
    localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Progress remains available for the current session.
  }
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
    state.lastTick = Date.now();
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
  return state.jackpotDone ? CONFIG.CHAT_SCRIPT_WITH_JACKPOT : CONFIG.CHAT_SCRIPT_NO_JACKPOT;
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
  const canGivePassword = state.jackpotDone && state.chatStep >= CONFIG.CHAT_MIN_MESSAGES_BEFORE_PASSWORD;
  for (const entry of script.slice(0, state.chatStep)) {
    rows.push(message("user", entry.userText), message("bot", entry.botReply));
    if (entry.action === "givePassword" && canGivePassword) {
      rows.push(message("bot", CONFIG.TEXTS.FINAL.replace("[PASSWORD]", () => CONFIG.ARCHIVE_PASSWORD)));
    }
  }
  const current = script[state.chatStep];
  if (current && state.replyAt !== null) {
    rows.push(message("user", current.userText), message("bot", "Печатает…", true));
  }
  log.replaceChildren(...rows);
  log.scrollTop = log.scrollHeight;

  const lastAction = script[state.chatStep - 1]?.action;
  if (lastAction === "redirectToWheel") {
    composer.replaceChildren(button("Перейти к колесу", "button gold", () => selectTab("wheel")));
  } else if (lastAction === "givePassword" && canGivePassword) {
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
  }
}

function sendMessage() {
  const entry = chatScript()[state.chatStep];
  if (!entry || state.replyAt !== null || state.nextPhraseAt !== null) return;

  state.replyAt = Date.now() + CONFIG.CHAT_TYPING_DELAY_MS;
  save();
  renderChat();
  scheduleReply();
}

function finishReply() {
  if (state.replyAt === null) return;
  clearTimeout(replyTimeout);
  state.chatStep += 1;
  state.nextPhraseAt = chatScript()[state.chatStep] ? Date.now() + CONFIG.CHAT_TYPING_DELAY_MS : null;
  state.replyAt = null;
  save();
  if (state.activeTab === "chat") renderChat();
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

function creditCoins(now = Date.now()) {
  if (!state.captchaDone || now < state.lastTick) return;
  const minutes = Math.floor((now - state.lastTick) / CONFIG.MINUTE_MS);
  if (minutes === 0) return;
  state.balance += minutes * CONFIG.COINS_PER_MINUTE;
  state.lastTick += minutes * CONFIG.MINUTE_MS;
  save();
}

function renderWheel() {
  const running = state.pendingSpin !== null;
  const selected = stakes.find((option) => option.id === state.stake);
  $("balance").textContent = state.balance;
  $("attempts").textContent = `${state.spinCount} / ?${state.jackpotDone ? " · 🎉" : ""}`;
  for (const [index, element] of [...$("stakes").children].entries()) {
    const option = stakes[index];
    element.setAttribute("aria-pressed", String(option.id === state.stake));
    element.disabled = running || option.amount() > state.balance || option.amount() === 0;
  }
  $("spin").disabled = running || selected.amount() > state.balance || selected.amount() === 0;
  const label = state.jackpotDone ? CONFIG.POST_JACKPOT_SPIN_LABEL : CONFIG.SPIN_BUTTON_LABELS[state.spinCount];
  $("spin").textContent = running ? "Колесо крутится…" : label;
  const resultText = running ? "Ждём остановки колеса" : state.result?.text ?? "Выберите ставку и крутите колесо";
  if ($("result").textContent !== resultText) $("result").textContent = resultText;
  $("result").dataset.outcome = running ? "" : state.result?.outcome ?? "";
}

function updateCoinTimer() {
  const elapsed = Math.max(0, Date.now() - state.lastTick);
  const seconds = Math.max(0, Math.ceil((CONFIG.MINUTE_MS - elapsed) / 1000));
  $("coin-timer").textContent = `+${CONFIG.COINS_PER_MINUTE} монет через ${seconds} с`;
}

function rollOutcome(spinNumber, stakeId) {
  if (spinNumber === CONFIG.FORCE_LOSE_SPIN) return "lose";
  if (spinNumber === CONFIG.JACKPOT_SPIN) return "jackpot";

  const roll = Math.random();
  if (state.jackpotDone) return roll < CONFIG.POST_JACKPOT_WIN_CHANCE ? "win" : "lose";
  if (stakeId === "min" && roll < CONFIG.BONUS_CHANCE_MIN) return "bonus";
  const chance = { min: CONFIG.WIN_CHANCE_MIN, mid: CONFIG.WIN_CHANCE_MID, all: CONFIG.WIN_CHANCE_ALL }[stakeId];
  return roll < chance ? "win" : "lose";
}

function resultText(outcome, number, stakeId) {
  const texts = CONFIG.TEXTS;
  if (number === CONFIG.FORCE_LOSE_SPIN) return pick(texts.SPIN_49);
  if (outcome === "jackpot") return pick(texts.JACKPOT);
  if (outcome === "win") return texts.WIN;
  if (outcome === "bonus") return texts.BONUS;
  if (state.jackpotDone) return pick(texts.AFTER_JACKPOT);
  if (stakeId === "all") return pick(texts.LOSE_ALL);
  return stakeId === "mid" ? texts.LOSE_MID : texts.LOSE_MIN;
}

function spin() {
  if (state.pendingSpin) return;
  creditCoins();
  const option = stakes.find((item) => item.id === state.stake);
  const amount = option.amount();
  if (amount <= 0 || amount > state.balance) return;

  const number = state.spinCount + 1;
  const outcome = rollOutcome(number, option.id);
  const sectors = CONFIG.WHEEL_SECTORS.flatMap((kind, index) => kind === outcome ? [index] : []);
  const position = positionFor(pick(sectors));
  state.balance -= amount;
  // Store the debit, outcome and deadline together so a reload cannot reroll a stake.
  state.pendingSpin = {
    amount, number, outcome, position, endAt: Date.now() + CONFIG.SPIN_DURATION_MS,
    text: resultText(outcome, number, option.id)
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
    state.jackpotDone = true;
    state.chatStep = 0;
    state.replyAt = null;
    state.nextPhraseAt = null;
    clearTimeout(replyTimeout);
    if (state.activeTab === "chat") renderChat();
  }
  state.spinCount = number;
  state.position = position;
  state.result = { outcome, text };
  state.pendingSpin = null;
  save();

  setWheelPosition(position);
  const arrow = $("arrow");
  arrow.classList.remove("bounce");
  void arrow.offsetWidth;
  arrow.classList.add("bounce");
  renderWheel();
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
    const animateRotation = (element, from, to) => element.animate(
      [{ transform: `rotate(${from}deg)` }, { transform: `rotate(${to}deg)` }], timeline
    );
    spinAnimations = [animateRotation(disk, start, end)];
    for (const icon of disk.querySelectorAll(".wheel-icon")) {
      spinAnimations.push(animateRotation(icon, -start, -end));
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

function renderScreen() {
  const cabinet = state.currentScreen === "cabinet";
  $("captcha").hidden = cabinet;
  $("chat").hidden = !cabinet || state.activeTab !== "chat";
  $("wheel").hidden = !cabinet || state.activeTab !== "wheel";
  $("navigation").hidden = !cabinet;
  for (const tab of $("navigation").querySelectorAll("[data-tab]")) {
    if (tab.dataset.tab === state.activeTab) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  if (!cabinet) return;
  if (state.activeTab === "chat") renderChat();
  else {
    renderWheel();
    updateCoinTimer();
    const welcome = $("wheel-welcome");
    if (!state.modalShown && !welcome.open) welcome.showModal();
  }
}

function selectTab(tab) {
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
  state = newGame();
  initCaptcha();
  setWheelPosition(state.position);
  save();
  renderScreen();
}

for (const tab of $("navigation").querySelectorAll("[data-tab]")) {
  tab.addEventListener("click", () => selectTab(tab.dataset.tab));
}
$("wheel-welcome").addEventListener("close", () => {
  state.modalShown = true;
  save();
});
$("reset").addEventListener("click", reset);
$("spin").addEventListener("click", spin);
renderSoundToggle();
$("sound-toggle").addEventListener("click", toggleSound);
document.querySelector(".game").addEventListener("click", (event) => {
  if (!event.target.closest("#sound-toggle")) startAudio();
});
$("captcha-input").addEventListener("keydown", startAudio);

initCaptcha();
initWheel();
setWheelPosition(state.position);
creditCoins();
save();
renderScreen();
resumeSpin();
scheduleReply();

function updateClock() {
  const previousBalance = state.balance;
  creditCoins();
  if (state.activeTab === "wheel" && state.captchaDone) {
    if (previousBalance !== state.balance) renderWheel();
    updateCoinTimer();
  }
}
setInterval(updateClock, 1000);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  updateClock();
  if (state.pendingSpin?.endAt <= Date.now()) finishSpin();
  scheduleReply();
});
