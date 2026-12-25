import { CONFIG } from "./settings.js";
import { GAME_IDS, SLOT_SYMBOLS, WELCOME_HINT } from "./content.js";
import { CHAT_SERIES } from "./content/chat.js";
import { FINAL_PASSWORD_LINE, LEVEL_STORY, SECOND_LEVEL_STORY_REVISION } from "./content/level-story.js";
import { VIP_CHAT } from "./content/vip.js";
import { pick, randomInt } from "./random.js";
import { positionFor, startPosition } from "./wheel-geometry.js";
import { balanceLimit, isRecord, createGlobal, restoreGlobal, syncProgress, localSnapshot, canSwitch, levelAttempts, archiveAvailable } from "./levels.js";
import { readProgress, storeProgress, acceptProgress } from "./storage.js";
import { startScratchEvents } from "./scratch-events.js";
import { restoreItems } from "./items.js";
import { drawGameVersions, isFreePlay } from "./game-variants.js";
import { activeRoundGame } from "./rules.js";
import { cycleJackpotTargets } from "./cycle-rules.js";

function randomCode(...excluded) {
  const reserved = [CONFIG.story.FINAL_PASSWORD, ...excluded];
  let value = Math.floor(Math.random() * 10000);
  while (reserved.includes(String(value).padStart(4, "0"))) value = (value + 1) % 10000;
  return String(value).padStart(4, "0");
}

function levelNumbers(local) {
  return [GAME_IDS.map(id => local.digits[id] ?? local.giftDigits[id]).join(""), local.password];
}

export function issueArchivePassword(progress, local = progress) {
  const others = [progress, ...Object.values(progress.global.snapshots)].filter(level => level !== local);
  const excluded = [levelNumbers(local)[0], ...(local.sentNumbers ?? []).slice(0, CONFIG.cycles.VIP_AFTER_NUMBERS), ...others.flatMap(levelNumbers)];
  if (typeof local.password !== "string" || !/^\d{4}$/.test(local.password) ||
      local.password === CONFIG.story.FINAL_PASSWORD || excluded.includes(local.password)) {
    local.password = randomCode(...excluded);
  }
  return local.password;
}

function generateDigits(previous) {
  const code = randomCode(...(previous ?? []));
  return Object.fromEntries(GAME_IDS.map((id, i) => [id, code[i]]));
}

function newChallengeProgress(previous) {
  return {
    gamesUnlocked: false,
    cardFound: false,
    cardFlipped: false,
    pinSeen: false,
    recoveryCards: [],
    recoverySupport: false,
    recoveryReplies: 0,
    recoveryHintUsed: false,
    welcomeHintUsed: false,
    cardActivated: CONFIG.cards.WELCOME_COUNT === 0,
    welcomeCardCount: CONFIG.cards.WELCOME_COUNT,
    numberSent: false,
    digits: {},
    giftDigits: generateDigits(previous),
    prizeAttempts: Object.fromEntries(Object.entries(CONFIG.progression.PRIZE_ATTEMPTS).map(([id, range]) => [id, randomInt(range)])),
    slot: { attempts: 0, stake: "min", round: null },
    boxes: { attempts: 0, extraOpened: 0, round: null },
    scratch: { attempts: 0, round: null, digitPlanInitialized: true },
    support: { game: "wheel", pending: null, messages: [], requestedAtZero: false }
  };
}

function newLocal(previous) {
  const seed = pick(CONFIG.captcha.CAPTCHA_SEEDS);
  return {
    cycle: 1, events: {}, roundIds: {},
    agreement: { accepted: false, revealed: 1, checked: [] },
    storyComplete: false, password: null, hammer: { earned: false, held: false, used: false },
    items: restoreItems(),
    hints: {}, incoming: [], unread: 0, postStoryMs: 0,
    currentScreen: "captcha", captchaDone: false, seed, draft: seed,
    rulesShown: 1, balance: CONFIG.economy.START_BALANCE, ...newChallengeProgress(previous),
    spinCount: 0, jackpotDone: false, chatStep: 0, activeTab: "chat",
    gameWelcomesShown: {}, stake: "min", position: startPosition,
    pendingSpin: null, replyAt: null, nextPhraseAt: null, result: null
  };
}

function newGame() {
  const progress = { formatVersion: CONFIG.storage.FORMAT_VERSION, global: createGlobal(), achievements: {}, ...newLocal() };
  syncProgress(progress);
  return progress;
}

function prepareLevel(local, level, previousBalance) {
  Object.assign(local, {
    currentScreen: "cabinet",
    captchaDone: true,
    agreement: { ...local.agreement, accepted: true },
    balance: Math.min(balanceLimit(level), previousBalance + CONFIG.levels[level - 1].openingCoins),
    cardActivated: true,
    welcomeCardCount: 0,
    events: { ...local.events, playIntro: true },
  });
  if (level === 3) prepareFreePlay(local);
  if (level === 4) {
    prepareExpansionItems(local);
    local.gamesUnlocked = true;
  }
  return local;
}

function prepareFreePlay(local) {
  local.cycleJackpots ??= cycleJackpotTargets();
  local.sentNumbers = Array.isArray(local.sentNumbers)
    ? local.sentNumbers.filter(code => typeof code === "string" && /^\d{4}$/.test(code)) : [];
  for (const entry of local.incoming) {
    if (entry.type === "bot" && /^Номер принят\. Начинается цикл №\d+\.$/.test(entry.text)) {
      entry.text = VIP_CHAT.numberAccepted;
    }
  }
  if (GAME_IDS.every(id => local.versions?.[id] === 1 || local.versions?.[id] === 2)) return;
  local.versions = drawGameVersions();
  prepareExpansionItems(local);
}

function prepareExpansionItems(local) {
  local.hammer = { earned: true, held: true, used: false };
  for (const id of ["hammer", "timeMachine", "compass"]) {
    local.items.unlocked[id] = true;
    local.items.owned[id] = true;
  }
  delete local.slot.adDefense;
  delete local.scratch.special;
}

function restoreLocal(raw, level) {
  const saved = localSnapshot(raw);
  const defaults = newLocal();
  for (const [key, fallback] of Object.entries(defaults)) {
    if (isRecord(fallback)) {
      saved[key] = { ...fallback, ...(isRecord(saved[key]) ? saved[key] : {}) };
    } else if (Array.isArray(fallback) ? !Array.isArray(saved[key]) :
      fallback !== null && typeof saved[key] !== typeof fallback) saved[key] = fallback;
  }
  if (!CONFIG.captcha.CAPTCHA_SEEDS.includes(saved.seed)) saved.seed = defaults.seed;
  if (typeof raw.draft !== "string") saved.draft = saved.seed;
  if (!Array.isArray(saved.agreement.checked)) saved.agreement.checked = [];
  saved.items = restoreItems(saved.items);
  if (!Array.isArray(saved.support.messages)) saved.support.messages = [];
  saved.support.messages = saved.support.messages.filter(isRecord);
  // Старые сохранения снимали блокировку помощи только при нулевом балансе.
  if (!saved.support.pending && saved.balance > 0 && saved.balance < CONFIG.economy.MIN_STAKE) {
    saved.support.requestedAtZero = false;
  }
  saved.incoming = saved.incoming.filter(entry => isRecord(entry) && typeof entry.text === "string");
  saved.recoveryCards = saved.recoveryCards.filter(isRecord);
  for (const key of ["balance", "spinCount", "recoveryReplies", "unread", "cycle"]) {
    if (!Number.isSafeInteger(saved[key]) || saved[key] < 0) saved[key] = defaults[key];
  }
  saved.balance = Math.min(saved.balance, balanceLimit(level));
  for (const game of [saved.slot, saved.boxes, saved.scratch]) {
    if (!Number.isSafeInteger(game.attempts) || game.attempts < 0) game.attempts = 0;
    if (!isRecord(game.round)) game.round = null;
  }
  if (!Number.isSafeInteger(saved.boxes.extraOpened) || saved.boxes.extraOpened < 0) {
    const round = saved.boxes.round;
    const knownExtras = round?.mode === "level2" && isRecord(round.opened) ? Object.keys(round.opened).length - 1 : 0;
    saved.boxes.extraOpened = Math.max(knownExtras, Number(saved.boxes.secondOpened === true));
  }
  const rewind = saved.slot.round?.rewind;
  if (rewind && (!isRecord(rewind) || !Number.isInteger(rewind.index) || rewind.index < 0 || rewind.index > 2 ||
      typeof rewind.symbol !== "string" || (rewind.symbol !== "jackpot" && !Object.hasOwn(SLOT_SYMBOLS, rewind.symbol)) ||
      !Number.isFinite(rewind.endAt) || saved.slot.round.symbols?.length !== 3 ||
      !Array.isArray(saved.slot.round.symbols))) delete saved.slot.round.rewind;
  const armor = saved.slot.armored;
  if (armor && (!Number.isSafeInteger(armor.hits) || armor.hits < 0 ||
      !Array.isArray(armor.lines) || !armor.lines.every(line => typeof line === "string") ||
      !Number.isInteger(armor.cursor) || !armor.lines[armor.cursor] ||
      !(armor.nextAt === null || Number.isFinite(armor.nextAt)))) delete saved.slot.armored;
  const spin = saved.pendingSpin;
  if (!isRecord(spin) || !Number.isSafeInteger(spin.amount) || spin.amount <= 0 ||
      !Number.isSafeInteger(spin.number) || spin.number <= 0 || !Number.isFinite(spin.endAt) ||
      (spin.position != null && !Number.isFinite(spin.position)) || (spin.text != null && typeof spin.text !== "string") ||
      !["win", "lose", "real", "jackpot", "bonus"].includes(spin.outcome)) saved.pendingSpin = null;
  // Honor an old bonus payout without stopping on the new display-only sector.
  const legacyBonusPosition = positionFor(CONFIG.wheel.WHEEL_SECTORS.indexOf("lose"));
  if (saved.pendingSpin?.outcome === "bonus") saved.pendingSpin.position = legacyBonusPosition;
  if (saved.result?.outcome === "bonus") saved.position = legacyBonusPosition;
  if (raw.welcomeHintUsed == null) delete saved.welcomeHintUsed;
  if (!raw.scratch?.digitPlanInitialized) saved.scratch.digitPlanInitialized = false;
  if (!saved.scratch.digitPlanInitialized) {
    if (!("scratch" in saved.digits)) saved.prizeAttempts.scratch = randomInt(CONFIG.progression.PRIZE_ATTEMPTS.scratch);
    saved.scratch.digitPlanInitialized = true;
  }
  // An early levels build stored the physical password in the first chat.
  if (GAME_IDS.map(id => saved.giftDigits[id]).join("") === CONFIG.story.FINAL_PASSWORD) {
    const id = GAME_IDS.find(key => !(key in saved.digits)) ?? GAME_IDS.at(-1);
    saved.giftDigits[id] = String((Number(saved.giftDigits[id]) + 1) % 10);
    if (id in saved.digits) saved.digits[id] = saved.giftDigits[id];
  }


  if (saved.slot.adDefense) startScratchEvents(saved);
  saved.welcomeHintUsed ??= [saved.support.pending, ...saved.support.messages].some(message => message?.userText === WELCOME_HINT);
  if (saved.hints.finale && saved.incoming.some(entry => entry.name === "Пользователь_406")) {
    saved.hints.finale = { ...saved.hints.finale, done: true };
  }
  saved.incoming?.forEach((entry, index, entries) => {
    const [cardHintAuthor, [cardHint]] = CHAT_SERIES.recoveryCard;
    if (entry.type === "guest" && entry.name === cardHintAuthor &&
        entry.text === "Они их прямо на страницах прячут. Присматривайся к краям экрана и всяким странным деталям") {
      entry.text = cardHint;
    }
    if (entry.type !== "system") return;
    const series = Object.values(CHAT_SERIES).find(([name]) =>
      entry.text === name + " забанен" || entry.text.startsWith(name + " заблокирован "));
    if (!series) return;
    const [name, , reply] = series;
    entry.text = name + " забанен";
    const next = entries[index + 1];
    if (next?.type === "bot") {
      next.text = reply;
      next.name = "admin";
    }
  });
  if (level === 4 && (!Number.isSafeInteger(saved.events.vipEligible) || saved.events.vipEligible < 0)) {
    saved.events.vipEligible = 0;
  }
  return saved;
}

// Object property order can change when a level is parked and restored.
function sameData(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" ||
      Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every(key => Object.hasOwn(b, key) && sameData(a[key], b[key]));
}

function updateSecondLevelStory(local) {
  const { secondIntro, secondEnding } = local.events;
  if (secondIntro && secondIntro.revision !== SECOND_LEVEL_STORY_REVISION) {
    local.events.secondIntro = {
      cursor: local.gamesUnlocked ? LEVEL_STORY.secondIntro.length : 0,
      revision: SECOND_LEVEL_STORY_REVISION
    };
  }
  if (!local.storyComplete && secondEnding?.revision !== SECOND_LEVEL_STORY_REVISION &&
      (secondEnding || local.numberSent)) {
    local.events.secondEnding = { cursor: Number(local.numberSent), revision: SECOND_LEVEL_STORY_REVISION };
  }
}

function load() {
  try {
    const saved = readProgress();
    if (!isRecord(saved) || saved.formatVersion !== CONFIG.storage.FORMAT_VERSION) return newGame();
    const global = restoreGlobal(saved.global);
    for (const id of Object.keys(global.snapshots)) global.snapshots[id] = restoreLocal(global.snapshots[id], Number(id));
    const progress = {
      formatVersion: CONFIG.storage.FORMAT_VERSION, global,
      achievements: isRecord(saved.achievements) ? saved.achievements : {},
      ...restoreLocal(saved, global.current)
    };
    for (const id of global.unlocked) {
      const local = id === global.current ? progress : global.snapshots[id];
      if (id > 1 && local?.currentScreen === "level-entry") {
        const previous = id - 1 === global.current ? progress : global.snapshots[id - 1];
        prepareLevel(local, id, previous?.balance ?? 0);
      }
      if (id === 2 && local) updateSecondLevelStory(local);
      if (id === 3 && local) {
        prepareFreePlay(local);
        for (const entry of local.incoming) {
          if (entry.type === "guest" && entry.name === "Пользователь 405" &&
              entry.text === "короче, держи настоящий пароль от флешки: " + CONFIG.story.FINAL_PASSWORD) {
            entry.text = FINAL_PASSWORD_LINE + CONFIG.story.FINAL_PASSWORD;
          }
        }
        if (global.finished && local.events.thirdIntro && !local.events.thirdFinal && !local.gamesUnlocked) {
          const cursor = LEVEL_STORY.thirdFinal.findIndex(entry => entry.action === "finalPassword") + 1;
          local.events.thirdFinal = { cursor };
        }
      }
      if (id === 4 && local?.slot.round?.outcome === "real") {
        local.slot.round.symbols = ["jackpot", "jackpot", "jackpot"];
        if (local.slot.round.rewind) local.slot.round.rewind.symbol = "jackpot";
      }
      if (id >= 3 || !local?.storyComplete) continue;
      if (GAME_IDS.every(game => game in local.digits)) issueArchivePassword(progress, local);


    }
    syncProgress(progress);
    if (sameData(saved, progress)) acceptProgress();
    return progress;
  } catch {
    // The original record is protected by storage.js until the next successful backup.
    return newGame();
  }
}

let state = load();

function save() {
  syncProgress(state);
  return storeProgress(state);
}

function unlockNextLevel() {
  const { current, unlocked } = state.global;
  const target = current + 1;
  if (!archiveAvailable(state) || target > CONFIG.levels.length || unlocked.includes(target)) return false;
  unlocked.push(target);
  if (save()) return true;
  unlocked.pop();
  return false;
}

function finishArchive(now = Date.now()) {
  const { current, unlocked } = state.global;
  const target = current + 1;
  if (!archiveAvailable(state) || !state.events.unpack || target > CONFIG.levels.length || unlocked.includes(target)) return false;
  const unpack = state.events.unpack;
  if (!Number.isFinite(unpack.end) || now < unpack.end) return false;
  delete state.events.unpack;
  unlocked.push(target);
  if (switchLevel(target)) return true;
  unlocked.pop();
  state.events.unpack = unpack;
  return false;
}

function switchLevel(target) {
  if (!canSwitch(state, target)) return false;
  syncProgress(state);
  const { current, snapshots } = state.global;
  const next = snapshots[target] ?? prepareLevel(newLocal(levelNumbers(state)), target, state.balance);
  const parked = { ...snapshots, [current]: localSnapshot(state) };
  delete parked[target];
  const candidate = {
    formatVersion: state.formatVersion, achievements: state.achievements,
    global: { ...state.global, current: target, snapshots: parked }, ...next
  };
  syncProgress(candidate);
  if (!storeProgress(candidate)) return false;
  state = candidate;
  return true;
}

export function pendingCycleNumber() {
  if (!isFreePlay(state) || !state.global.finished || !state.gamesUnlocked ||
      activeRoundGame(state) || state.items.pending || state.support.pending ||
      !GAME_IDS.every(id => id in state.digits)) return "";
  return levelNumbers(state)[0];
}

export function completeFreeCycle() {
  const number = pendingCycleNumber();
  if (!number || state.activeTab !== "chat") return false;
  const attempts = levelAttempts(state);
  const cycleTotals = Object.fromEntries(Object.entries(attempts).map(([id, count]) => [id, (state.global.cycleTotals?.[id] ?? 0) + count]));
  const sentNumbers = [...(state.sentNumbers ?? []), number];
  const fresh = newChallengeProgress([...levelNumbers(state), ...sentNumbers.slice(0, CONFIG.cycles.VIP_AFTER_NUMBERS)]);
  const chatPosition = { chatStep: state.chatStep, order: state.support.messages.length };
  const candidate = {
    ...state,
    global: { ...state.global, cycleTotals },
    cycle: state.cycle + 1,
    sentNumbers,
    events: { ...state.events },
    cycleJackpots: cycleJackpotTargets(),
    nextVersions: {},
    versions: drawGameVersions(),
    digits: fresh.digits,
    giftDigits: fresh.giftDigits,
    prizeAttempts: fresh.prizeAttempts,
    slot: fresh.slot, boxes: fresh.boxes, scratch: fresh.scratch,
    hammer: { earned: true, held: true, used: false },
    roundIds: {}, spinCount: 0, jackpotDone: false, numberSent: false,
    position: startPosition, result: null, pendingSpin: null,
    nearMissAt: {}, wheelJackpotHintIndex: 0,
    incoming: [...state.incoming, { type: "user", text: number, ...chatPosition }],
  };
  if (!candidate.events.vipAvailable && sentNumbers.length >= CONFIG.cycles.VIP_AFTER_NUMBERS) {
    candidate.events.vipAvailable = true;
    candidate.password = null;
    issueArchivePassword(candidate);
    candidate.events.vipAccess = { cursor: 0, nextAt: Date.now() + CONFIG.chat.CHAT_TYPING_DELAY_MS };
  } else candidate.incoming.push({ type: "bot", text: VIP_CHAT.numberAccepted, ...chatPosition });
  delete candidate.victory;
  syncProgress(candidate);
  if (!storeProgress(candidate)) return false;
  state = candidate;
  return true;
}

function resetProgress() {
  state = newGame();
}

export { state, save, resetProgress, newGame, unlockNextLevel, finishArchive, switchLevel };
