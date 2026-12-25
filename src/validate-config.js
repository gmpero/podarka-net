const rangedPrizeGames = ["wheel", "boxes", "scratch"];

function requireValue(condition, path) {
  if (!condition) throw new RangeError(`Некорректная настройка игры: ${path}`);
}

export function validateConfig(config) {
  requireValue(Array.isArray(config.levels) && config.levels.length === 4 &&
    [1, 2, "mixed", "vip"].every((version, i) => config.levels[i]?.version === version &&
      typeof config.levels[i].title === "string" && config.levels[i].title.trim() &&
      Number.isSafeInteger(config.levels[i].openingCoins) && config.levels[i].openingCoins >= 0), "levels");
  requireValue(/^\d{4}$/.test(config.story?.FINAL_PASSWORD) && typeof config.story.FINAL_PASSWORD === "string", "story.FINAL_PASSWORD");
  requireValue(["EXIT_AFTER_MS", "SAVE_INTERVAL_MS", "RETURN_DELAY_MS"]
    .every(key => Number.isSafeInteger(config.credits?.[key]) && config.credits[key] > 0), "credits");
  const { CUES, PORTAL_END_SECONDS, OUTRO_SECONDS, REFERENCE_SECONDS } = config.credits;
  requireValue(Array.isArray(CUES) && CUES.length === 9 && CUES[0] === 0 &&
    CUES.every((t, i) => Number.isFinite(t) && (!i || t > CUES[i - 1])) &&
    [PORTAL_END_SECONDS, OUTRO_SECONDS, REFERENCE_SECONDS].every(Number.isFinite) &&
    CUES[5] < PORTAL_END_SECONDS && PORTAL_END_SECONDS < CUES[6] &&
    CUES.at(-1) < OUTRO_SECONDS && OUTRO_SECONDS < REFERENCE_SECONDS, "credits.timeline");
  const values = {
    storage: "STORAGE_KEY SOUND_KEY FORMAT_VERSION",
    archive: "UNPACK_MS ZOOM_MS",
    captcha: "CAPTCHA_SEEDS CAPTCHA_MIN_LENGTH CAPTCHA_MAX_LENGTH CAPTCHA_DIGIT_SUM",
    economy: "START_BALANCE MIN_STAKE STAKE_STEP WIN_MULTIPLIER LEVEL_SUPPORT_COINS SUPPORT_COINS MAX_BALANCE LATE_MAX_BALANCE",
    cycles: "VIP_AFTER_NUMBERS JACKPOT_INTERVAL WIN_CHANCE INITIAL_CLASSIC_CHANCE VARIANT_SWITCH_CHANCE",
    vip: "WHEEL_WIN_CHANCE BOX_RISK_CHANCE SCRATCH_WIN_CHANCE",
    cards: "WELCOME_COUNT CARD_PIN CARD_COINS LIMIT SPAWN_ON_LOW_BALANCE COINS PIN_RANGE RECOVERY_COINS FLIP_MS PULSE_MS",
    progression: "PRIZE_ATTEMPTS POST_PRIZE_WIN_CHANCE NEAR_MISS_FIRST NEAR_MISS_INTERVALS REMINDER_EVERY VICTORY_MS WIN_MS REAL_JACKPOT_CHANCE REAL_JACKPOT_MULTIPLIER",
    wheel: "SPIN_DURATION_MS WIN_CHANCE_MIN WIN_CHANCE_MID WIN_CHANCE_ALL BONUS_COINS WHEEL_TURNS COMPASS_UNLOCK_SPINS MATH_AD_SPINS WHEEL_SECTORS NEAR_MISS_ANGLE NEAR_MISS_OFFSET",
    slot: "SLOT_WIN_CHANCE_MIN WIN_CHANCE_MID WIN_CHANCE_ALL SPIN_MS NEAR_MISS_MS PREVIEW_MS REVEAL_MS REPLACEMENT_MS FAST_REEL_MS REEL_MS DAMAGE_HITS PRIZE_SPINS HINT_SPINS MILESTONES SHAKE_MS ARMORED_INTRO_MS MACHINE_UNLOCK_HITS ARMORED_NEAR_MISS_INTERVAL REWIND_MS",
    boxes: "BOX_COST AFTER_HAMMER FALSE_BEFORE FALSE_AFTER MULTI_FROM SHOW_CONTENTS_MS SHUFFLE_MS FAST_SHUFFLE_MS FAST_SHUFFLE_ATTEMPT TIME_MACHINE_INTERVAL REPEAT_JACKPOT_INTERVAL",
    valeraAds: "WARNING_HIT ACTIVATE_HIT MAX_WINDOWS WINDOWS_PER_CLOSE CHAT_HINT_CLOSES SOUND_INTERVAL_MS SOUND_VOLUME",
    adblock: "KEY INSTALL_MS UPDATE_MS STAGE_ENDS PAUSES",
    scratch: "SCRATCH_COST SCRATCH_WIN_CHANCE LEVEL2_WIN_CHANCE CELLS MATCHES ERASE_FRACTION FEEDBACK_MS FLAKE_MS FALSE_BEFORE FALSE_AFTER SECOND_SYMBOL_CHANCE LICENSE_ATTEMPTS CHECK_ATTEMPTS EVENT_PRIORITY LEVEL2_PRIZE_RANGE LEVEL2_RETRY_RANGE LEVEL2_REPEAT_CHANCE COMPASS_FIRST COMPASS_INTERVAL",
    robotCheck: "DURATION_MS TARGET_MS FAST_TARGET_MS SPAWN_DELAY_MS TARGET_PX FIRST_CHECK_HITS MISS_POINTS HINT_FAILURES EXTRA_TIME_FRACTION EXTRA_TIME_STEP_FRACTION EXTRA_TIME_MAX_FRACTION SECOND_PHASE_HITS SECOND_CHECK_HIT_POINTS AUTO_POINTS_PER_SECOND AUTO_HIT_PENALTY AUTO_TICK_MS AUTO_ADAPT_FRACTION AUTO_ADAPT_STEP_FRACTION AUTO_ADAPT_MAX_FRACTION",
    chat: "CHAT_TYPING_DELAY_MS SECOND_LEVEL_TYPING_DELAY_MS NEXT_PHRASE_MS CARD_HINT_ACTIVE_MS SERIES_LINE_MS POST_STORY_HINT_MS ACTIVE_TICK_MS",
    achievements: "SUPPORT_GRANTS GAME_ATTEMPTS SLOT_SPINS ARMORED_HITS BALANCE_TARGET TOAST_MS",
    loader: "PHRASE_MS WORKER_WAIT_MS PREVIEW_MS FIRST_VISIT_MS ARCHIVE_REVISIT_MS SLOW_MS PARALLEL_IMAGES SEEN_KEY",
    audio: "EFFECTS_VOLUME TRANSITION_VOLUME WHEEL_VOLUME COIN_VOLUME HIT_VOLUME ARMORED_VOLUME BREAK_VOLUME ACHIEVEMENT_VOLUME MESSAGE_VOLUME BOMB_VOLUME SLOT_VOLUME SCRATCH_VOLUME GIFT_VOLUME VICTORY_VOLUME WHEEL_RECORDING_SECONDS SLOT_RECORDING_SECONDS",
    music: "MASTER_VOLUME FADE_MS FADE_IN_MS FADE_IN_START_FRACTION TRANSITION_MS ZONES TRACKS",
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

  const { storage, archive, captcha, economy, cards, progression, wheel, slot, boxes, scratch, loader, cache, audio } = config;
  const steps = config.vip.LOSS_STEPS;
  requireValue(Array.isArray(steps) && steps[0]?.[0] === 1 && steps.at(-1)?.[1] === 1 &&
    steps.every((step, i) => Array.isArray(step) && step.length === 2 && integer(step[0]) &&
      unit(step[1]) && (step[1] <= 1 / 3 || step[1] === 1) &&
      (!i || (step[0] > steps[i - 1][0] && step[1] > steps[i - 1][1]))), "vip.LOSS_STEPS");
  requireValue(integer(economy.LATE_MAX_BALANCE) && economy.LATE_MAX_BALANCE >= economy.MAX_BALANCE &&
    config.achievements.BALANCE_TARGET <= economy.LATE_MAX_BALANCE, "economy.LATE_MAX_BALANCE");
  requireValue(integer(economy.MAX_BALANCE) && economy.START_BALANCE <= economy.MAX_BALANCE && economy.MIN_STAKE <= economy.MAX_BALANCE, "economy.MAX_BALANCE");
  requireValue(integer(config.cycles.VIP_AFTER_NUMBERS) && config.cycles.VIP_AFTER_NUMBERS < 1000 &&
    range(config.cycles.JACKPOT_INTERVAL), "cycles");
  requireValue(unit(scratch.GOLD_CHANCE) && unit(scratch.STRIPS_CHANCE) &&
    scratch.GOLD_CHANCE + scratch.STRIPS_CHANCE <= 1 && unit(scratch.STRIPS_BOMB_CHANCE) &&
    integer(scratch.GOLD_MULTIPLIER) && integer(scratch.STRIPS_MULTIPLIER), "scratch.expansion tickets");
  requireValue(archive.UNPACK_MS >= 8000 && archive.UNPACK_MS <= 12000 && archive.ZOOM_MS > 0, 'archive');
  requireValue(integer(boxes.MULTI_FROM, 2) && integer(boxes.TIME_MACHINE_INTERVAL) &&
    integer(boxes.REPEAT_JACKPOT_INTERVAL), "boxes.level2");
  requireValue(range(scratch.LEVEL2_PRIZE_RANGE) && range(scratch.LEVEL2_RETRY_RANGE) &&
    integer(scratch.COMPASS_FIRST) && integer(scratch.COMPASS_INTERVAL) &&
    scratch.CELLS >= scratch.MATCHES + 3 && scratch.LEVEL2_WIN_CHANCE + scratch.LEVEL2_REPEAT_CHANCE <= 1, "scratch.level2");
  requireValue(integer(boxes.FAST_SHUFFLE_ATTEMPT, 2) && boxes.FAST_SHUFFLE_MS > 0 &&
    boxes.FAST_SHUFFLE_MS <= boxes.SHUFFLE_MS, "boxes.shuffle");
  for (const [value, name] of [[storage.STORAGE_KEY, "storage.STORAGE_KEY"],
    [loader.SEEN_KEY, "loader.SEEN_KEY"], [cache.PREFIX, "cache.PREFIX"], [cache.VERSION, "cache.VERSION"]]) {
    requireValue(typeof value === "string" && value.trim(), name);
  }
  requireValue(integer(captcha.CAPTCHA_MIN_LENGTH) && integer(captcha.CAPTCHA_MAX_LENGTH, captcha.CAPTCHA_MIN_LENGTH) &&
    integer(captcha.CAPTCHA_DIGIT_SUM, 0), "captcha.length/digit sum");
  requireValue(Array.isArray(captcha.CAPTCHA_SEEDS) && captcha.CAPTCHA_SEEDS.length &&
    captcha.CAPTCHA_SEEDS.every(seed => typeof seed === "string" && seed.length && [...seed].length < captcha.CAPTCHA_MAX_LENGTH &&
      (seed.match(/\d/g) ?? []).reduce((sum, digit) => sum + Number(digit), 0) <= captcha.CAPTCHA_DIGIT_SUM), "captcha.CAPTCHA_SEEDS");
  requireValue(integer(economy.START_BALANCE, 0) && integer(economy.MIN_STAKE) && integer(economy.STAKE_STEP) &&
    integer(economy.LEVEL_SUPPORT_COINS) && integer(economy.SUPPORT_COINS) && Number.isFinite(economy.WIN_MULTIPLIER) && economy.WIN_MULTIPLIER > 0, "economy");
  requireValue(cards.WELCOME_COUNT === 0 || cards.WELCOME_COUNT === 1, "cards.WELCOME_COUNT");
  requireValue(typeof cards.SPAWN_ON_LOW_BALANCE === "boolean", "cards.SPAWN_ON_LOW_BALANCE");
  requireValue(typeof cards.CARD_PIN === "string" && /^\d{4}$/.test(cards.CARD_PIN) && integer(cards.CARD_COINS) &&
    integer(cards.RECOVERY_COINS) && range(cards.COINS), "cards.nominals/PIN");
  requireValue(range(cards.PIN_RANGE, 1000) && cards.PIN_RANGE[1] <= 9999 && integer(cards.LIMIT, 0) &&
    cards.LIMIT <= cards.PIN_RANGE[1] - cards.PIN_RANGE[0] + (Number(cards.CARD_PIN) >= cards.PIN_RANGE[0] &&
      Number(cards.CARD_PIN) <= cards.PIN_RANGE[1] ? 0 : 1), "cards.LIMIT/PIN_RANGE");
  for (const id of rangedPrizeGames) requireValue(range(progression.PRIZE_ATTEMPTS[id]), `progression.PRIZE_ATTEMPTS.${id}`);
  requireValue(integer(wheel.COMPASS_UNLOCK_SPINS) && integer(wheel.MATH_AD_SPINS, wheel.COMPASS_UNLOCK_SPINS) &&
    integer(slot.MACHINE_UNLOCK_HITS), "item thresholds");
  requireValue(integer(slot.PRIZE_SPINS), "slot.PRIZE_SPINS");
  requireValue(range(slot.ARMORED_NEAR_MISS_INTERVAL), "slot.ARMORED_NEAR_MISS_INTERVAL");
  requireValue(integer(progression.REMINDER_EVERY) && integer(progression.NEAR_MISS_FIRST) &&
    Array.isArray(progression.NEAR_MISS_INTERVALS) && progression.NEAR_MISS_INTERVALS.length &&
    progression.NEAR_MISS_INTERVALS.every(value => integer(value)), "progression.near miss/reminder");
  requireValue(integer(wheel.BONUS_COINS) &&
    integer(wheel.WHEEL_TURNS) && wheel.SPIN_DURATION_MS > 0 && Number.isFinite(wheel.NEAR_MISS_ANGLE) &&
    wheel.NEAR_MISS_ANGLE >= 0 && wheel.NEAR_MISS_ANGLE < 1, "wheel");
  const sectors = ["win", "lose", "device-prize", "jackpot"];
  requireValue(Array.isArray(wheel.WHEEL_SECTORS) && sectors.every(kind => wheel.WHEEL_SECTORS.includes(kind)) &&
    wheel.WHEEL_SECTORS.every(kind => sectors.includes(kind)), "wheel.WHEEL_SECTORS");
  requireValue(slot.NEAR_MISS_MS >= slot.PREVIEW_MS && slot.PREVIEW_MS >= slot.REVEAL_MS && slot.REEL_MS > 0 &&
    slot.FAST_REEL_MS > 0, "slot.timing");
  requireValue(integer(boxes.BOX_COST), "boxes.BOX_COST");
  requireValue(integer(scratch.SCRATCH_COST) && integer(scratch.MATCHES, 2) && integer(scratch.CELLS, scratch.MATCHES) &&
    scratch.CELLS <= 7 * (scratch.MATCHES - 1), "scratch.cost/cells/matches");
  requireValue(range(scratch.LICENSE_ATTEMPTS) && Array.isArray(scratch.CHECK_ATTEMPTS) && scratch.CHECK_ATTEMPTS.length > 0 &&
    scratch.CHECK_ATTEMPTS.every((attempts, index, checks) => range(attempts) &&
      (!index || attempts[0] > checks[index - 1][1])), "scratch.special attempt ranges");
  requireValue(Array.isArray(scratch.EVENT_PRIORITY) && scratch.EVENT_PRIORITY.length === 3 &&
    ["jackpot", "check", "license"].every(event => scratch.EVENT_PRIORITY.includes(event)), "scratch.EVENT_PRIORITY");
  const check = config.robotCheck;
  requireValue(check.DURATION_MS > 0 && check.FAST_TARGET_MS > 0 && check.FAST_TARGET_MS <= check.TARGET_MS && check.SPAWN_DELAY_MS > 0 &&
    integer(check.TARGET_PX, 44) && integer(check.FIRST_CHECK_HITS) &&
    integer(check.MISS_POINTS) && check.MISS_POINTS <= 100 && integer(check.HINT_FAILURES) &&
    check.EXTRA_TIME_FRACTION <= check.EXTRA_TIME_MAX_FRACTION, "robotCheck");
  requireValue(integer(check.SECOND_PHASE_HITS) && integer(check.SECOND_CHECK_HIT_POINTS) &&
    check.SECOND_PHASE_HITS * check.SECOND_CHECK_HIT_POINTS < 100 &&
    Number.isFinite(check.AUTO_POINTS_PER_SECOND) && check.AUTO_POINTS_PER_SECOND > 0 &&
    integer(check.AUTO_HIT_PENALTY) && check.AUTO_HIT_PENALTY <= 100 && check.AUTO_TICK_MS > 0 &&
    check.AUTO_ADAPT_FRACTION <= check.AUTO_ADAPT_MAX_FRACTION, "robotCheck.second phase");
  requireValue(integer(check.THIRD_DURATION_MS) && integer(check.THIRD_TARGET_MS) &&
    integer(check.THIRD_HIT_POINTS) && check.THIRD_HIT_POINTS <= 100 &&
    integer(check.BOMB_HIT_PENALTY) && check.BOMB_HIT_PENALTY <= 100 && integer(check.BOMB_BLAST_MS) &&
    unit(check.BOMB_CHANCE) && unit(check.BOMB_CHANCE_STEP) && unit(check.MIN_BOMB_CHANCE) &&
    check.MIN_BOMB_CHANCE <= check.BOMB_CHANCE && integer(check.MAX_CONSECUTIVE_BOMBS) &&
    integer(check.THIRD_OBJECT_GROUP_SIZE, 2) && integer(check.THIRD_MISTAKE_LIMIT), "robotCheck.third check");
  requireValue(integer(storage.FORMAT_VERSION) && integer(progression.REAL_JACKPOT_MULTIPLIER), "storage / jackpot");
  requireValue([boxes.AFTER_HAMMER, boxes.FALSE_BEFORE, boxes.FALSE_AFTER].every(pair => range(pair)), "boxes.ranges");
  requireValue(Array.isArray(slot.DAMAGE_HITS) && slot.DAMAGE_HITS.length === 3 && slot.DAMAGE_HITS.every((value, i, hits) => integer(value) && (!i || value > hits[i - 1])), "slot.DAMAGE_HITS");
  const ads = config.valeraAds;
  const adblock = config.adblock;
  requireValue(typeof adblock.KEY === "string" && adblock.KEY.trim() && integer(adblock.INSTALL_MS) &&
    integer(adblock.UPDATE_MS) && adblock.UPDATE_MS <= adblock.INSTALL_MS &&
    Array.isArray(adblock.STAGE_ENDS) && adblock.STAGE_ENDS.length === 6 && adblock.STAGE_ENDS.at(-1) === 100 &&
    adblock.STAGE_ENDS.every((end, index, stages) => integer(end) && (!index || end > stages[index - 1])), "adblock");
  requireValue(Array.isArray(adblock.PAUSES) && adblock.PAUSES.every((pause, index, pauses) =>
    Array.isArray(pause) && pause.length === 2 && integer(pause[0]) && pause[0] < 100 && integer(pause[1]) &&
    (!index || pause[0] > pauses[index - 1][0])), "adblock.PAUSES");
  requireValue(integer(ads.WARNING_HIT) && ads.ACTIVATE_HIT === ads.WARNING_HIT + 1 &&
    ads.ACTIVATE_HIT < slot.DAMAGE_HITS[2] && integer(ads.MAX_WINDOWS) &&
    integer(ads.WINDOWS_PER_CLOSE) && integer(ads.CHAT_HINT_CLOSES) && ads.SOUND_INTERVAL_MS > 0, "valeraAds");
  requireValue(integer(slot.HINT_SPINS) && Array.isArray(slot.MILESTONES) && slot.MILESTONES.every((value, i, steps) => integer(value) && (!i || value > steps[i - 1])), "slot.hints");
  requireValue(integer(scratch.FALSE_BEFORE) && integer(scratch.FALSE_AFTER), "scratch.false jackpot");
  requireValue(["SUPPORT_GRANTS", "GAME_ATTEMPTS", "SLOT_SPINS", "ARMORED_HITS", "BALANCE_TARGET"].every(key =>
    integer(config.achievements[key])) && config.chat.ACTIVE_TICK_MS > 0, "achievements / timings");
  requireValue(integer(loader.PARALLEL_IMAGES) && loader.PHRASE_MS > 0, "loader");
  requireValue(Number.isFinite(audio.WHEEL_RECORDING_SECONDS) && audio.WHEEL_RECORDING_SECONDS > 0, "audio.WHEEL_RECORDING_SECONDS");
  requireValue(Number.isFinite(audio.SLOT_RECORDING_SECONDS) && audio.SLOT_RECORDING_SECONDS > 0, "audio.SLOT_RECORDING_SECONDS");
  const musicFile = file => typeof file === "string" && /^assets\/audio\/music\/[a-z\d_-]+\.(wav|mp3)$/.test(file);
  const musicTrack = track => musicFile(track?.file) &&
    (track.level2Rate === undefined || (unit(track.level2Rate) && track.level2Rate > 0)) &&
    (track.loop === false || musicFile(track.level2File) || track.level2Rate !== undefined) &&
    Number.isFinite(track.volume) && track.volume >= 0;
  const { ZONES, TRACKS } = config.music;
  requireValue(TRACKS?.credits?.loop === false && ZONES && Object.values(TRACKS).every(musicTrack) &&
    ["intro", "chat", "games", "slot", "wheel", "boxes", "scratch", "credits"].every(zone =>
      Object.hasOwn(ZONES, zone) && (ZONES[zone] === null || Object.hasOwn(TRACKS, ZONES[zone]))), "music tracks");
}
