export const CONFIG = {
  // Версия формата прогресса и постоянный ключ настроек звука.
  storage: {
    FORMAT_VERSION: 2,
    STORAGE_KEY: "uslugi-net:v1",
  },
  story: {
    ARCHIVE_PASSWORD: "0315",
  },
  // Заготовки, длина и сумма цифр.
  captcha: {
    CAPTCHA_SEEDS: ["К7Р2М","С3Н5Г","Л1Ё6Д","М4О2Р","З8И1М"],
    CAPTCHA_MIN_LENGTH: 8,
    CAPTCHA_MAX_LENGTH: 16,
    CAPTCHA_DIGIT_SUM: 10,
  },
  // Ставки и суммы в монетах, положительный множитель.
  economy: {
    MIN_STAKE: 2,
    MID_STAKE: 10,
    WIN_MULTIPLIER: 1.5,
    SUPPORT_COINS: 1000,
    START_BALANCE: 0,
  },
  // Номиналы, лимит карт, диапазон PIN и длительность анимаций в мс.
  cards: {
    // Приветственная карта одна. Ноль отключает её в новом прохождении.
    WELCOME_COUNT: 1,
    CARD_PIN: "4176",
    CARD_COINS: 3000,
    LIMIT: 5,
    SPAWN_ON_LOW_BALANCE: true,
    COINS: [100,1000],
    PIN_RANGE: [1000,9999],
    RECOVERY_COINS: 1000,
    FLIP_MS: 240,
    PULSE_MS: 350,
  },
  // Диапазоны сюжетных попыток включительно, вероятность от 0 до 1, блокировка в мс.
  progression: {
    PRIZE_ATTEMPTS: {"wheel":[20,30],"boxes":[30,40],"scratch":[25,30]},
    POST_PRIZE_WIN_CHANCE: 0.1,
    NEAR_MISS_FIRST: 3,
    NEAR_MISS_INTERVALS: [3,4],
    REMINDER_EVERY: 10,
    VICTORY_MS: 5000,
    WIN_MS: 1500,
    REAL_JACKPOT_CHANCE: 0.01,
    REAL_JACKPOT_MULTIPLIER: 3,
  },
  // Вероятности от 0 до 1, длительность в мс, смещение в секторах.
  wheel: {
    SPIN_DURATION_MS: 5000,
    WIN_CHANCE_MIN: 0.4,
    BONUS_CHANCE_MIN: 0.05,
    WIN_CHANCE_MID: 0.3,
    WIN_CHANCE_ALL: 0.05,
    BONUS_COINS: 1,
    WHEEL_TURNS: 6,
    WHEEL_SECTORS: ["win","lose","jackpot","lose","win","lose","bonus","lose"],
    NEAR_MISS_ANGLE: 0.59,
    NEAR_MISS_OFFSET: 0.73,
  },
  // Вероятности от 0 до 1, длительности этапов в мс.
  slot: {
    SLOT_WIN_CHANCE_MIN: 0.2,
    WIN_CHANCE_MID: 0.3,
    WIN_CHANCE_ALL: 0.05,
    // Пороги повреждений и завершённых прокрутов.
    DAMAGE_HITS: [3,6,10],
    PRIZE_SPINS: 300,
    HINT_SPINS: 30,
    MILESTONES: [15,30,50,100,200,300,500,750,900],
    SHAKE_MS: 240,
    SPIN_MS: 850,
    NEAR_MISS_MS: 1400,
    PREVIEW_MS: 650,
    REVEAL_MS: 290,
    REPLACEMENT_MS: 170,
    FAST_REEL_MS: 55,
    REEL_MS: 110,
  },
  // Цена в монетах.
  boxes: {
    BOX_COST: 75,
    AFTER_HAMMER: [5,10],
    FALSE_BEFORE: [5,6],
    FALSE_AFTER: [10,12],
  },
  // Цена в монетах, вероятность и доля стирания от 0 до 1, длительности в мс.
  scratch: {
    SCRATCH_COST: 100,
    SCRATCH_WIN_CHANCE: 0.33,
    FALSE_BEFORE: 3,
    FALSE_AFTER: 6,
    // Показываем символы в начале фактического порядка стирания.
    SECOND_SYMBOL_CHANCE: 0.65,
    CELLS: 6,
    MATCHES: 3,
    ERASE_FRACTION: 0.6,
    FEEDBACK_MS: 95,
    FLAKE_MS: 210,
  },
  // Задержка реплик в мс.
  chat: {
    CHAT_TYPING_DELAY_MS: 2000,
    NEXT_PHRASE_MS: 2000,
    CARD_HINT_ACTIVE_MS: 90000,
    SERIES_LINE_MS: 1300,
    POST_STORY_HINT_MS: 45000,
    ACTIVE_TICK_MS: 1000,
  },
  // Пороги достижений и время уведомления.
  achievements: { SUPPORT_GRANTS: 6, GAME_ATTEMPTS: 100, TOAST_MS: 4000 },
  // Громкость от 0 до 1. Длительность записи в секундах.
  audio: {
    SLOT_VOLUME: 0.6,
    SCRATCH_VOLUME: 0.4,
    GIFT_VOLUME: 0.65,
    VICTORY_VOLUME: 0.65,
    WHEEL_RECORDING_SECONDS: 5,
    SLOT_RECORDING_SECONDS: 0.84,
  },
  // Длительности в мс, число параллельных изображений.
  loader: {
    PHRASE_MS: 3200,
    WORKER_WAIT_MS: 2500,
    PREVIEW_MS: 10500,
    FIRST_VISIT_MS: 12000,
    SLOW_MS: 20000,
    PARALLEL_IMAGES: 6,
    SEEN_KEY: "podarka-net:startup-seen",
  },
  // Длительности и задержки CSS-анимаций в мс, целые числа от 0.
  visuals: {
    STARTUP_SPIN_MS: 800,
    WHEEL_BOUNCE_MS: 390,
    STAKE_TRANSITION_MS: 160,
    SLOT_ROLLING_MS: 220,
    BOX_OPEN_MS: 380,
    BOX_GLOW_MS: 420,
    BOX_GLOW_DELAY_MS: 110,
    BOX_PRIZE_MS: 280,
    BOX_PRIZE_DELAY_MS: 200,
  },
  // Версия кеша изображений. Меняйте при замене под тем же именем.
  cache: {
    PREFIX: "podarka-net-images-",
    VERSION: "v3",
  },
};
