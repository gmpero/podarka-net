import { CONFIG } from "./settings.js";
import { GAME_IDS, WELCOME_HINT } from "./content.js";
import { CHAT_SERIES } from "./content/chat.js";
import { pick, randomInt } from "./random.js";
import { startPosition } from "./wheel-geometry.js";
import { readProgress, storeProgress } from "./storage.js";
import { startScratchEvents } from "./scratch-events.js";

function newChallengeProgress() {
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
    giftDigits: Object.fromEntries(GAME_IDS.map(id => [id, String(Math.floor(Math.random() * 10))])),
    prizeAttempts: Object.fromEntries(Object.entries(CONFIG.progression.PRIZE_ATTEMPTS).map(([id, range]) => [id, randomInt(range)])),
    slot: { attempts: 0, stake: "min", round: null },
    boxes: { attempts: 0, round: null },
    scratch: { attempts: 0, round: null, digitPlanInitialized: true },
    support: { game: "wheel", pending: null, messages: [], requestedAtZero: false }
  };
}

function newGame() {
  const seed = pick(CONFIG.captcha.CAPTCHA_SEEDS);
  return {
    formatVersion: CONFIG.storage.FORMAT_VERSION,
    agreement: { accepted: false, revealed: 1, checked: [] },
    storyComplete: false, password: null, hammer: { earned: false, held: false, used: false },
    achievements: {}, hints: {}, incoming: [], unread: 0, postStoryMs: 0,
    currentScreen: "captcha", captchaDone: false, seed, draft: seed,
    rulesShown: 1, balance: CONFIG.economy.START_BALANCE, ...newChallengeProgress(),
    spinCount: 0, jackpotDone: false, chatStep: 0, activeTab: "chat",
    gameWelcomesShown: {}, stake: "min", position: startPosition,
    pendingSpin: null, replyAt: null, nextPhraseAt: null, result: null
  };
}

function load() {
  try {
    const saved = readProgress();
    if (saved?.formatVersion === CONFIG.storage.FORMAT_VERSION && CONFIG.captcha.CAPTCHA_SEEDS.includes(saved.seed)) {
      if (!saved.scratch.digitPlanInitialized) {
        if (!("scratch" in saved.digits)) saved.prizeAttempts.scratch = randomInt(CONFIG.progression.PRIZE_ATTEMPTS.scratch);
        saved.scratch.digitPlanInitialized = true;
      }
      if (saved.slot.adDefense) startScratchEvents(saved);
      saved.welcomeHintUsed ??= [saved.support.pending, ...saved.support.messages].some(message => message?.userText === WELCOME_HINT);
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
      return saved;
    }
  } catch {
    // A blocked storage provider or unreadable save still permits a new game.
  }
  return newGame();
}

let state = load();

function save() {
  storeProgress(state);
}

function resetProgress() {
  state = newGame();
}

export { state, save, resetProgress, newGame };
