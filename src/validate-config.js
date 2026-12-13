const gameIds = ["slot", "wheel", "boxes", "scratch"];

function requireValue(condition, path) {
  if (!condition) throw new RangeError(`Некорректная настройка игры: ${path}`);
}

export function validateConfig(config) {
  const values = {
    storage: "STORAGE_KEY FORMAT_VERSION",
    story: "ARCHIVE_PASSWORD CHAT_MIN_MESSAGES_BEFORE_PASSWORD",
    captcha: "CAPTCHA_SEEDS CAPTCHA_MIN_LENGTH CAPTCHA_MAX_LENGTH CAPTCHA_DIGIT_SUM",
    economy: "START_BALANCE MIN_STAKE MID_STAKE WIN_MULTIPLIER SUPPORT_COINS",
    cards: "WELCOME_COUNT CARD_PIN CARD_COINS LIMIT SPAWN_ON_LOW_BALANCE COINS PIN_RANGE RECOVERY_COINS FLIP_MS PULSE_MS",
    progression: "PRIZE_ATTEMPTS POST_PRIZE_WIN_CHANCE NEAR_MISS_FIRST NEAR_MISS_INTERVALS REMINDER_EVERY VICTORY_MS WIN_MS REAL_JACKPOT_CHANCE REAL_JACKPOT_MULTIPLIER",
    wheel: "SPIN_DURATION_MS WIN_CHANCE_MIN WIN_CHANCE_MID WIN_CHANCE_ALL BONUS_CHANCE_MIN BONUS_COINS WHEEL_TURNS WHEEL_SECTORS NEAR_MISS_ANGLE NEAR_MISS_OFFSET",
    slot: "SLOT_WIN_CHANCE_MIN WIN_CHANCE_MID WIN_CHANCE_ALL SPIN_MS NEAR_MISS_MS PREVIEW_MS REVEAL_MS REPLACEMENT_MS FAST_REEL_MS REEL_MS DAMAGE_HITS HINT_SPINS MILESTONES SHAKE_MS",
    boxes: "BOX_COST AFTER_HAMMER FALSE_BEFORE FALSE_AFTER",
    scratch: "SCRATCH_COST SCRATCH_WIN_CHANCE CELLS MATCHES ERASE_FRACTION FEEDBACK_MS FLAKE_MS FALSE_BEFORE FALSE_AFTER SECOND_SYMBOL_CHANCE",
    chat: "CHAT_TYPING_DELAY_MS NEXT_PHRASE_MS CARD_HINT_ACTIVE_MS SERIES_LINE_MS POST_STORY_HINT_MS ACTIVE_TICK_MS",
    achievements: "SUPPORT_GRANTS GAME_ATTEMPTS SLOT_SPINS TOAST_MS",
    loader: "PHRASE_MS WORKER_WAIT_MS PREVIEW_MS FIRST_VISIT_MS SLOW_MS PARALLEL_IMAGES SEEN_KEY",
    audio: "SLOT_VOLUME SCRATCH_VOLUME GIFT_VOLUME VICTORY_VOLUME WHEEL_RECORDING_SECONDS SLOT_RECORDING_SECONDS",
    visuals: "STARTUP_SPIN_MS WHEEL_BOUNCE_MS STAKE_TRANSITION_MS SLOT_ROLLING_MS BOX_OPEN_MS BOX_GLOW_MS BOX_GLOW_DELAY_MS BOX_PRIZE_MS BOX_PRIZE_DELAY_MS",
    cache: "PREFIX VERSION"
  };
  const integer = (value, min = 1) => Number.isSafeInteger(value) && value >= min;
  const unit = value => Number.isFinite(value) && value >= 0 && value <= 1;
  const range = (pair, min = 1) => Array.isArray(pair) && pair.length === 2 &&
    pair.every(value => integer(value, min)) && pair[0] <= pair[1];

  for (const [group, keys] of Object.entries(values)) {
    for (const key of keys.split(" ")) {
      const value = config[group]?.[key];
      const path = `${group}.${key}`;
      requireValue(value !== undefined && value !== null, path);
      if (/CHANCE|VOLUME|FRACTION|OFFSET/.test(key)) requireValue(unit(value), path);
      else if (key.endsWith("_MS")) requireValue(integer(value, 0), path);
    }
  }

  const { storage, story, captcha, economy, cards, progression, wheel, slot, boxes, scratch, loader, cache, audio } = config;
  for (const [value, name] of [[storage.STORAGE_KEY, "storage.STORAGE_KEY"], [story.ARCHIVE_PASSWORD, "story.ARCHIVE_PASSWORD"],
    [loader.SEEN_KEY, "loader.SEEN_KEY"], [cache.PREFIX, "cache.PREFIX"], [cache.VERSION, "cache.VERSION"]]) {
    requireValue(typeof value === "string" && value.trim(), name);
  }
  requireValue(integer(story.CHAT_MIN_MESSAGES_BEFORE_PASSWORD, 0), "story.CHAT_MIN_MESSAGES_BEFORE_PASSWORD");
  requireValue(integer(captcha.CAPTCHA_MIN_LENGTH) && integer(captcha.CAPTCHA_MAX_LENGTH, captcha.CAPTCHA_MIN_LENGTH) &&
    integer(captcha.CAPTCHA_DIGIT_SUM, 0), "captcha.length/digit sum");
  requireValue(Array.isArray(captcha.CAPTCHA_SEEDS) && captcha.CAPTCHA_SEEDS.length &&
    captcha.CAPTCHA_SEEDS.every(seed => typeof seed === "string" && seed.length && [...seed].length < captcha.CAPTCHA_MAX_LENGTH &&
      (seed.match(/\d/g) ?? []).reduce((sum, digit) => sum + Number(digit), 0) <= captcha.CAPTCHA_DIGIT_SUM), "captcha.CAPTCHA_SEEDS");
  requireValue(integer(economy.START_BALANCE, 0) && integer(economy.MIN_STAKE) && integer(economy.MID_STAKE, economy.MIN_STAKE) &&
    integer(economy.SUPPORT_COINS) && Number.isFinite(economy.WIN_MULTIPLIER) && economy.WIN_MULTIPLIER > 0, "economy");
  requireValue(cards.WELCOME_COUNT === 0 || cards.WELCOME_COUNT === 1, "cards.WELCOME_COUNT");
  requireValue(typeof cards.SPAWN_ON_LOW_BALANCE === "boolean", "cards.SPAWN_ON_LOW_BALANCE");
  requireValue(typeof cards.CARD_PIN === "string" && /^\d{4}$/.test(cards.CARD_PIN) && integer(cards.CARD_COINS) &&
    integer(cards.RECOVERY_COINS) && range(cards.COINS), "cards.nominals/PIN");
  requireValue(range(cards.PIN_RANGE, 1000) && cards.PIN_RANGE[1] <= 9999 && integer(cards.LIMIT, 0) &&
    cards.LIMIT <= cards.PIN_RANGE[1] - cards.PIN_RANGE[0] + (Number(cards.CARD_PIN) >= cards.PIN_RANGE[0] &&
      Number(cards.CARD_PIN) <= cards.PIN_RANGE[1] ? 0 : 1), "cards.LIMIT/PIN_RANGE");
  for (const id of gameIds) requireValue(range(progression.PRIZE_ATTEMPTS[id]), `progression.PRIZE_ATTEMPTS.${id}`);
  requireValue(integer(progression.REMINDER_EVERY) && integer(progression.NEAR_MISS_FIRST) &&
    Array.isArray(progression.NEAR_MISS_INTERVALS) && progression.NEAR_MISS_INTERVALS.length &&
    progression.NEAR_MISS_INTERVALS.every(value => integer(value)), "progression.near miss/reminder");
  requireValue(wheel.BONUS_CHANCE_MIN <= wheel.WIN_CHANCE_MIN && integer(wheel.BONUS_COINS) &&
    integer(wheel.WHEEL_TURNS) && wheel.SPIN_DURATION_MS > 0 && Number.isFinite(wheel.NEAR_MISS_ANGLE) &&
    wheel.NEAR_MISS_ANGLE >= 0 && wheel.NEAR_MISS_ANGLE < 1, "wheel");
  const sectors = ["win", "lose", "bonus", "jackpot"];
  requireValue(Array.isArray(wheel.WHEEL_SECTORS) && sectors.every(kind => wheel.WHEEL_SECTORS.includes(kind)) &&
    wheel.WHEEL_SECTORS.every(kind => sectors.includes(kind)), "wheel.WHEEL_SECTORS");
  requireValue(slot.NEAR_MISS_MS >= slot.PREVIEW_MS && slot.PREVIEW_MS >= slot.REVEAL_MS && slot.REEL_MS > 0 &&
    slot.FAST_REEL_MS > 0, "slot.timing");
  requireValue(integer(boxes.BOX_COST), "boxes.BOX_COST");
  requireValue(integer(scratch.SCRATCH_COST) && integer(scratch.MATCHES, 2) && integer(scratch.CELLS, scratch.MATCHES) &&
    scratch.CELLS <= 7 * (scratch.MATCHES - 1), "scratch.cost/cells/matches");
  requireValue(integer(storage.FORMAT_VERSION) && integer(progression.REAL_JACKPOT_MULTIPLIER), "storage / jackpot");
  requireValue([boxes.AFTER_HAMMER, boxes.FALSE_BEFORE, boxes.FALSE_AFTER].every(pair => range(pair)), "boxes.ranges");
  requireValue(Array.isArray(slot.DAMAGE_HITS) && slot.DAMAGE_HITS.length === 3 && slot.DAMAGE_HITS.every((value, i, hits) => integer(value) && (!i || value > hits[i - 1])), "slot.DAMAGE_HITS");
  requireValue(integer(slot.HINT_SPINS) && Array.isArray(slot.MILESTONES) && slot.MILESTONES.every((value, i, steps) => integer(value) && (!i || value > steps[i - 1])), "slot.hints");
  requireValue(integer(scratch.FALSE_BEFORE) && integer(scratch.FALSE_AFTER), "scratch.false jackpot");
  requireValue(["SUPPORT_GRANTS", "GAME_ATTEMPTS", "SLOT_SPINS"].every(key => integer(config.achievements[key])) && config.chat.ACTIVE_TICK_MS > 0, "achievements / timings");
  requireValue(integer(loader.PARALLEL_IMAGES) && loader.PHRASE_MS > 0, "loader");
  requireValue(Number.isFinite(audio.WHEEL_RECORDING_SECONDS) && audio.WHEEL_RECORDING_SECONDS > 0, "audio.WHEEL_RECORDING_SECONDS");
  requireValue(Number.isFinite(audio.SLOT_RECORDING_SECONDS) && audio.SLOT_RECORDING_SECONDS > 0, "audio.SLOT_RECORDING_SECONDS");
}
