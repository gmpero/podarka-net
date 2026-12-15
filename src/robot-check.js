import { CONFIG } from "../game.config.js";
import { playEffect, syncMusicZone } from "./audio.js";
import { announceRobotCheckHint } from "./chat-events.js";
import { ROBOT_CHECK } from "./content/robot-check.js";
import { $ } from "./dom.js";
import { refreshChallenge } from "./navigation-hooks.js";
import { activeRoundGame } from "./rules.js";
import { state, save } from "./state.js";
import { checkScritchyAchievements } from "./achievements.js";

let attempt;
let timer;

export function robotCheckAvailable() {
  const number = state.scratch.special?.pendingCheck;
  return number === 1 || number === 2 || number === 3;
}

function adaptiveBonus(failures, initial, step, maximum) {
  const threshold = CONFIG.robotCheck.HINT_FAILURES;
  return failures < threshold ? 0 : Math.min(maximum, initial + (failures - threshold) * step);
}

function stopAttempt(keepBlast = false) {
  clearTimeout(timer);
  attempt = undefined;
  if (!keepBlast) $("robot-arena").replaceChildren();
}

export function closeRobotCheck() {
  if (!$("robot-check").open) return;
  stopAttempt();
  $("robot-check").close();
  syncMusicZone();
}

function renderProgress(progress) {
  const displayed = Math.floor(progress);
  $("robot-meter").setAttribute("aria-valuenow", displayed);
  $("robot-percent").textContent = displayed + "%";
  const fill = $("robot-meter-fill");
  fill.style.width = progress + "%";
  fill.dataset.band = progress <= 30 ? "low" : progress <= 70 ? "medium" : "high";
}

function setProgress(delta) {
  attempt.progress = Math.max(0, Math.min(100, attempt.progress + delta));
  if (attempt.progress > 100 - 1e-8) attempt.progress = 100;
  renderProgress(attempt.progress);
  if (attempt.progress === 100) finishAttempt(true);
}

function finishAttempt(success, message = ROBOT_CHECK.FAILURE, keepBlast = false) {
  if (!attempt || state.scratch.special?.pendingCheck !== attempt.number) return;
  const { number } = attempt;
  stopAttempt(keepBlast);
  const special = state.scratch.special;
  if (success) {
    special.checksPassed = number;
    special.pendingCheck = null;
    if (state.scratch.round?.outcome === "check") state.scratch.round.result = ROBOT_CHECK.SUCCESS;
    checkScritchyAchievements();
  } else {
    const failures = special.failedChecks ??= {};
    failures[number] = (failures[number] ?? 0) + 1;
    if (failures[number] === CONFIG.robotCheck.HINT_FAILURES) announceRobotCheckHint(number);
  }
  save();
  $("robot-result").textContent = success ? ROBOT_CHECK.SUCCESS : message;
  $("robot-exit").textContent = success ? ROBOT_CHECK.CONTINUE : ROBOT_CHECK.EXIT;
  if (success) $("robot-exit").classList.add("robot-continue");
  $("robot-retry").hidden = success;
  $(success ? "robot-exit" : "robot-retry").focus();
  if (!keepBlast) playEffect(success ? "achievement" : "valera-break");
  if (success) refreshChallenge("scratch");
}

function drawBomb() {
  const { THIRD_OBJECT_GROUP_SIZE, MAX_CONSECUTIVE_BOMBS } = CONFIG.robotCheck;
  if (!attempt.objectsLeft) {
    attempt.objectsLeft = THIRD_OBJECT_GROUP_SIZE;
    const expected = THIRD_OBJECT_GROUP_SIZE * attempt.bombChance;
    const whole = Math.floor(expected);
    attempt.bombsLeft = whole + Number(Math.random() < expected - whole);
  }
  const bomb = attempt.bombsInRow < MAX_CONSECUTIVE_BOMBS && Math.random() * attempt.objectsLeft < attempt.bombsLeft;
  attempt.objectsLeft--;
  if (bomb || attempt.bombsLeft > attempt.objectsLeft) attempt.bombsLeft--;
  attempt.bombsInRow = bomb ? attempt.bombsInRow + 1 : 0;
  return bomb;
}

function showTarget(now) {
  const { DURATION_MS, TARGET_MS, FAST_TARGET_MS, THIRD_TARGET_MS } = CONFIG.robotCheck;
  const remaining = attempt.endAt - now;
  const timeLeft = remaining / DURATION_MS;
  const baseMs = attempt.number === 3 ? THIRD_TARGET_MS : FAST_TARGET_MS + (TARGET_MS - FAST_TARGET_MS) * timeLeft;
  const multiplier = attempt.lastAutoAt === null ? 1 + attempt.targetBonus : 1;
  const targetMs = Math.round(baseMs * multiplier);
  const bomb = attempt.number === 3 && drawBomb();
  attempt.bomb = bomb;
  attempt.x = Math.random() * 100 + "%";
  attempt.y = Math.random() * 100 + "%";
  const target = document.createElement("button");
  target.type = "button";
  target.className = bomb ? "robot-target robot-bomb" : "robot-target scratch-symbol-check";
  target.setAttribute("aria-label", bomb ? ROBOT_CHECK.BOMB : ROBOT_CHECK.TARGET);
  positionObject(target);
  $("robot-arena").replaceChildren(target);
  attempt.target = target;
  attempt.objectAt = now + targetMs;
}

function positionObject(node) {
  node.style.setProperty("--target-x", attempt.x);
  node.style.setProperty("--target-y", attempt.y);
}

function removeTarget(now) {
  $("robot-arena").replaceChildren();
  attempt.target = null;
  attempt.objectAt = now + CONFIG.robotCheck.SPAWN_DELAY_MS;
}

function registerMistake(penalty, hitBomb = false) {
  setProgress(-penalty);
  if (attempt.number === 3 && ++attempt.mistakes >= CONFIG.robotCheck.THIRD_MISTAKE_LIMIT) {
    finishAttempt(false, ROBOT_CHECK.TOO_MANY_MISTAKES, hitBomb);
    return;
  }
  if (!hitBomb) playEffect("hit");
}

function explodeBomb(now) {
  const arena = $("robot-arena");
  removeTarget(now);
  attempt.objectAt = now + Math.max(CONFIG.robotCheck.BOMB_BLAST_MS, CONFIG.robotCheck.SPAWN_DELAY_MS);
  const blast = document.createElement("span");
  blast.className = "robot-blast";
  blast.setAttribute("aria-hidden", "true");
  positionObject(blast);
  arena.append(blast);
  if (typeof blast.animate === "function") {
    const options = { duration: CONFIG.robotCheck.BOMB_BLAST_MS, easing: "ease-out" };
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frames = reduced ? [{ opacity: 0.55 }, { opacity: 0 }] : [{ opacity: 0.9, scale: 0.45 }, { opacity: 0, scale: 1.15 }];
    blast.animate(frames, { ...options, fill: "forwards" });
    if (!reduced) arena.animate([{ transform: "translateX(0)" }, { transform: "translateX(-3px)" },
      { transform: "translateX(3px)" }, { transform: "translateX(0)" }], options);
  }
  playEffect("robot-bomb");
  registerMistake(CONFIG.robotCheck.BOMB_HIT_PENALTY, true);
}
function tick(now = performance.now()) {
  clearTimeout(timer);
  if (!attempt || attempt.pausedAt !== null || document.hidden) return;
  const remaining = Math.max(0, attempt.endAt - now);
  const seconds = Math.ceil(remaining / 1000);
  $("robot-time").textContent = seconds + " с";
  if (attempt.lastAutoAt !== null) {
    const activeUntil = Math.min(now, attempt.endAt);
    const elapsed = activeUntil - attempt.lastAutoAt;
    attempt.lastAutoAt = activeUntil;
    setProgress(elapsed * attempt.autoRate / 1000);
    if (!attempt) return;
  }
  if (!remaining) {
    finishAttempt(false);
    return;
  }
  if (now >= attempt.objectAt) {
    if (attempt.target) {
      removeTarget(now);
      if (attempt.lastAutoAt === null && !attempt.bomb) {
        registerMistake(CONFIG.robotCheck.MISS_POINTS);
        if (!attempt) return;
      }
    } else showTarget(now);
  }
  const secondBoundary = attempt.endAt - (seconds - 1) * 1000;
  const updateAt = attempt.lastAutoAt === null ? Infinity : now + CONFIG.robotCheck.AUTO_TICK_MS;
  timer = setTimeout(tick, Math.max(1, Math.ceil(Math.min(secondBoundary, attempt.objectAt, updateAt) - now)));
}

function startAttempt() {
  $("robot-arena").replaceChildren();
  const now = performance.now();
  const config = CONFIG.robotCheck;
  const special = state.scratch.special;
  const number = special.pendingCheck;
  const failures = special.failedChecks?.[number] ?? 0;
  const targetBonus = adaptiveBonus(failures, config.EXTRA_TIME_FRACTION, config.EXTRA_TIME_STEP_FRACTION, config.EXTRA_TIME_MAX_FRACTION);
  const autoBonus = adaptiveBonus(failures, config.AUTO_ADAPT_FRACTION, config.AUTO_ADAPT_STEP_FRACTION, config.AUTO_ADAPT_MAX_FRACTION);
  const easierBombs = Math.max(0, failures - config.HINT_FAILURES + 1) * config.BOMB_CHANCE_STEP;
  attempt = {
    number,
    hits: 0,
    progress: 0,
    endAt: now + (number === 3 ? config.THIRD_DURATION_MS : config.DURATION_MS),
    objectAt: now + config.SPAWN_DELAY_MS,
    targetBonus,
    target: null,
    bomb: false,
    bombsInRow: 0,
    objectsLeft: 0,
    bombsLeft: 0,
    mistakes: 0,
    bombChance: Math.max(config.MIN_BOMB_CHANCE, config.BOMB_CHANCE - easierBombs),
    pausedAt: null,
    lastAutoAt: null,
    autoRate: config.AUTO_POINTS_PER_SECOND * (1 + autoBonus)
  };
  $("robot-check-title").textContent = number === 3 ? ROBOT_CHECK.THIRD_TITLE : ROBOT_CHECK.TITLE;
  $("robot-check-instructions").textContent = number === 3 ? ROBOT_CHECK.THIRD_INSTRUCTIONS : ROBOT_CHECK.INSTRUCTIONS;
  $("robot-result").textContent = "";
  $("robot-retry").hidden = true;
  $("robot-exit").textContent = ROBOT_CHECK.EXIT;
  $("robot-exit").classList.remove("robot-continue");
  renderProgress(0);
  tick(now);
}

export function openRobotCheck() {
  const dialog = $("robot-check");
  if (dialog.open || document.hidden || !robotCheckAvailable() || state.activeTab !== "scratch" || activeRoundGame(state)) return;
  dialog.showModal();
  syncMusicZone();
  startAttempt();
}

function handleArenaClick(event) {
  if (!attempt || attempt.pausedAt !== null || document.hidden) return;
  const now = performance.now();
  if (attempt.lastAutoAt !== null || now >= attempt.endAt || now >= attempt.objectAt) {
    tick(now);
    if (!attempt) return;
  }
  if (event.target === attempt.target && attempt.bomb) {
    explodeBomb(now);
  } else if (event.target === attempt.target) {
    removeTarget(now);
    if (attempt.lastAutoAt !== null) {
      setProgress(-CONFIG.robotCheck.AUTO_HIT_PENALTY);
      playEffect("hit");
    } else {
      const { number } = attempt;
      const hits = ++attempt.hits;
      const points = [100 / CONFIG.robotCheck.FIRST_CHECK_HITS, CONFIG.robotCheck.SECOND_CHECK_HIT_POINTS, CONFIG.robotCheck.THIRD_HIT_POINTS];
      setProgress(points[number - 1]);
      if (number === 2 && hits === CONFIG.robotCheck.SECOND_PHASE_HITS) {
        attempt.lastAutoAt = now;
        $("robot-result").textContent = ROBOT_CHECK.PHASE_CHANGE;
        playEffect("valera-ad");
      } else if (attempt) playEffect("coin");
    }
  } else if (event.target === $("robot-arena")) {
    registerMistake(CONFIG.robotCheck.MISS_POINTS);
  }
  tick(now);
}

function syncVisibility() {
  if (!attempt) return;
  const now = performance.now();
  if (document.hidden) {
    attempt.pausedAt ??= now;
    clearTimeout(timer);
  } else if (attempt.pausedAt !== null) {
    const pausedFor = now - attempt.pausedAt;
    attempt.endAt += pausedFor;
    attempt.objectAt += pausedFor;
    if (attempt.lastAutoAt !== null) attempt.lastAutoAt += pausedFor;
    attempt.pausedAt = null;
    tick(now);
  }
}

export function initRobotCheck() {
  $("robot-arena").style.setProperty("--robot-target-size", CONFIG.robotCheck.TARGET_PX + "px");
  $("robot-arena").addEventListener("click", handleArenaClick);
  $("robot-exit").addEventListener("click", closeRobotCheck);
  $("robot-retry").textContent = ROBOT_CHECK.RETRY;
  $("robot-retry").addEventListener("click", () => {
    if (!attempt && robotCheckAvailable() && !document.hidden) {
      startAttempt();
      $("robot-exit").focus();
    }
  });
  const dialog = $("robot-check");
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    closeRobotCheck();
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    stopAttempt();
    syncMusicZone();
    if (state.activeTab === "scratch") $("buy-scratch")?.focus({ preventScroll: true });
  });
  document.addEventListener("visibilitychange", syncVisibility);
}
