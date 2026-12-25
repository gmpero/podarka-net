import { offerRecoveryCard } from "../cards.js";
import { renderSupportShortcut } from "../chat.js";
import { announceWheelMathAd } from "../chat-events.js";
import { settleResult } from "../results.js";
import { recordEvent } from "../achievements.js";
import { WHEEL_TEXT } from "../content/games.js";
import { CONFIG } from "../../game.config.js";
import { CONTENT, wheelJackpotHints } from "../content.js";
import { $ } from "../dom.js";
import { pick } from "../random.js";
import { renderScreen } from "../navigation-hooks.js";
import { fullTurn, sectorAngle, normalize, positionFor, startPosition } from "../wheel-geometry.js";
import { state, save } from "../state.js";
import { wheelOutcome, isPrizeAttempt } from "../rules.js";
import { selectedStake, canPlay, credit, creditGameWin, debit, winPayout } from "../economy.js";
import { recordRoundStatistics } from "../play-statistics.js";
import { specialResultLine, takeNearMiss } from "../progression.js";
import { playWheelSound, stopGameSound, wheelSound } from "../audio.js";
import { renderStakeControls, renderAttempts, renderRoundNavigation, symbolIcon } from "../game-ui.js";
import { hasItem } from "../items.js";
import { celebrateJackpot } from "../victory.js";
import { LEVEL_WHEEL } from "../content/level-wheel.js";
import { LEVEL_WHEEL_MIN, levelWheelLanding } from "../level-wheel-geometry.js";
import { isFreePlay, isVip, vipLossChance } from "../game-variants.js";
import { cycleOutcome, finishCycleRound } from "../cycle-rules.js";
import { clearCompassReaction, compassDragging, compassReaction, compassWheelWidth, initCompassWheel, isCompassWheel, leaveCompassWheel, renderCompassWheel } from "./wheel-compass.js";

let spinAnimations = [];
let spinTimeout;
const devicePrizePosition = positionFor(CONFIG.wheel.WHEEL_SECTORS.indexOf("device-prize"));

function wheelOdds() {
  return JSON.stringify([
    CONFIG.wheel.WIN_CHANCE_MIN, CONFIG.wheel.WIN_CHANCE_MID, CONFIG.wheel.WIN_CHANCE_ALL,
    CONFIG.progression.POST_PRIZE_WIN_CHANCE, CONFIG.progression.REAL_JACKPOT_CHANCE,
    CONFIG.cycles.WIN_CHANCE, CONFIG.vip.WHEEL_WIN_CHANCE, CONFIG.vip.LOSS_STEPS,
  ]);
}

const initialWheelOdds = wheelOdds();

function annulmentReason(round) {
  if (wheelOdds() !== initialWheelOdds) return WHEEL_TEXT.ODDS_CHANGED;
  if (!round) return "";
  const position = round.position ?? state.position;
  const onDevicePrize = normalize(position - devicePrizePosition + sectorAngle / 2) <= sectorAngle;
  if (round.outcome === "device-prize" || (!isCompassWheel() && onDevicePrize)) {
    return WHEEL_TEXT.DISPLAY_PRIZE;
  }
  return "";
}

function annulPrize(reason) {
  state.pendingSpin = null;
  state.result = { outcome: "annulled", text: `${WHEEL_TEXT.PRIZE_ANNULLED} ${reason}` };
  clearCompassReaction();
  save();
  setWheelPosition(state.position);
  renderWheel();
}

function renderWheel() {
  renderCompassWheel();
  renderRoundNavigation();
  const running = state.pendingSpin !== null;
  $("balance").textContent = state.balance;
  renderAttempts($("attempts"), "wheel", state.pendingSpin?.number ?? state.spinCount);
  renderSupportShortcut();
  const spinLabels = CONTENT.SPIN_BUTTON_LABELS;
  const label = state.jackpotDone ? CONTENT.POST_JACKPOT_SPIN_LABEL : spinLabels[state.spinCount % spinLabels.length];
  renderStakeControls($("stakes"), state, $("spin"), amount => running ? WHEEL_TEXT.SPINNING : `${label} · ${amount} монет`, compassDragging(), state.pendingSpin);
  const reaction = compassReaction();
  const resultText = running ? WHEEL_TEXT.STOPPING
    : reaction || (state.result?.text ?? (!state.cardActivated ? WHEEL_TEXT.NO_CARD : WHEEL_TEXT.CHOOSE));
  if ($("result").textContent !== resultText) $("result").textContent = resultText;
  $("result").dataset.outcome = running || reaction ? "" : state.result?.outcome ?? "";
}

function resultText(outcome, stakeId, amount, attempt) {
  const texts = CONTENT.TEXTS;
  const lines = CONTENT.RESULT_LINES.wheel[outcome === "real" ? "win" : outcome];
  if (outcome === "real") return "НАСТОЯЩИЙ ДЖЕКПОТ! +" + winPayout(amount, outcome) + " монет. " + pick(lines);
  if (outcome === "jackpot") return pick([...lines, ...texts.JACKPOT]);
  const special = specialResultLine("wheel", attempt);
  if (outcome === "win") return `Выигрыш: +${winPayout(amount)} монет. ${special ?? pick(lines)}`;
  const classic = state.jackpotDone ? texts.AFTER_JACKPOT
    : stakeId === "all" ? texts.LOSE_ALL
    : [stakeId === "mid" ? texts.LOSE_MID : texts.LOSE_MIN];
  return "Без выигрыша. " + (special ?? pick([...lines, ...classic]));
}

function spin() {
  if (state.pendingSpin || compassDragging()) return;
  const option = selectedStake(state);
  const { amount } = option;
  if (!canPlay(amount)) return;
  const reason = annulmentReason();
  if (reason) {
    annulPrize(reason);
    return;
  }

  const number = state.spinCount + 1;
  const cycle = isFreePlay(state);
  const vip = isVip(state);
  const planned = cycle ? cycleOutcome(state, "wheel", number) : null;
  if (isCompassWheel()) {
    const sectorWidth = compassWheelWidth();
    const compass = hasItem(state, "compass");
    const guaranteed = planned === "real" || planned === "jackpot";
    const risk = vip && sectorWidth < fullTurn ? vipLossChance(state) : undefined;
    const forcedWin = risk === undefined ? guaranteed || undefined : Math.random() < 1 - risk;
    const landing = levelWheelLanding(sectorWidth, compass, Math.random, forcedWin);
    const outcome = landing.won ? (vip || "wheel" in state.digits ? "real" : "jackpot") : "lose";
    const text = cycle || vip ? resultText(outcome, option.id, amount, number) : outcome === "jackpot" ? LEVEL_WHEEL.jackpot
      : outcome === "real" ? LEVEL_WHEEL.repeat
      : (!compass && LEVEL_WHEEL.hints[number]) || resultText("lose", option.id, amount, number);
    startSpin({ amount, number, outcome, position: landing.position, nearMiss: false, text, sectorWidth });
    return;
  }
  const outcome = planned ?? wheelOutcome(state, number, option.id);
  const sectors = CONFIG.wheel.WHEEL_SECTORS.flatMap((kind, index) => kind === (outcome === "real" ? "jackpot" : outcome) ? [index] : []);
  const almostJackpot = !cycle && option.id !== "all" && isPrizeAttempt(state, "wheel", number);
  const nearMiss = !cycle && (almostJackpot || takeNearMiss("wheel", number, outcome));
  let text;
  const hintIndex = state.wheelJackpotHintIndex ?? 0;
  if (almostJackpot && hintIndex < wheelJackpotHints.length) {
    text = "Без выигрыша. " + wheelJackpotHints[hintIndex];
    state.wheelJackpotHintIndex = hintIndex + 1;
  } else {
    text = resultText(outcome, option.id, amount, number);
  }
  const position = nearMiss ? normalize(startPosition + sectorAngle * CONFIG.wheel.NEAR_MISS_ANGLE) : positionFor(pick(sectors));
  startSpin({ amount, number, outcome, position, nearMiss, text });
}

function startSpin(round) {
  const reason = annulmentReason(round);
  if (reason) {
    annulPrize(reason);
    return;
  }
  if (!debit(round.amount)) return;
  clearCompassReaction();
  // Store the debit, outcome and deadline together so a reload cannot reroll a stake.
  state.pendingSpin = {
    ...round, endAt: Date.now() + CONFIG.wheel.SPIN_DURATION_MS,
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
  stopGameSound(wheelSound);
  const reason = annulmentReason(pending);
  if (reason) {
    annulPrize(reason);
    return;
  }
  const { amount, number, outcome } = pending;
  const position = pending.position ?? state.position;
  const text = pending.text ?? "";
  const level2 = Number.isFinite(pending.sectorWidth);
  let payout = 0;
  if (level2 && state.global.current === 2 && outcome === "real") {
    payout = credit(amount);
    recordRoundStatistics(state.global.playStatistics, "jackpotReturn");
    celebrateJackpot("wheel", "real", payout);
  } else {
    payout = settleResult("wheel", outcome, amount);
    if (level2 && state.global.current === 2 && outcome === "jackpot") creditGameWin(winPayout(amount, "real") - payout);
  }
  if (outcome === "jackpot") {
    state.jackpotDone = true;
    state.nearMissAt ??= {};
    state.nearMissAt.wheel = number + pick(CONFIG.progression.NEAR_MISS_INTERVALS);
  }
  state.spinCount = number;
  state.position = position;
  const line = outcome === "jackpot" ? WHEEL_TEXT.JACKPOT(text, state.digits.wheel)
    : !level2 && outcome === "lose" && state.balance === 0 ? WHEEL_TEXT.ZERO_BALANCE : text.replace(/\+\d+ монет/, `+${payout} монет`);
  state.result = { outcome, text: line };
  state.pendingSpin = null;
  finishCycleRound(state, "wheel", number, outcome);
  if (level2 && (outcome === "jackpot" || outcome === "real") &&
      pending.sectorWidth === LEVEL_WHEEL_MIN && hasItem(state, "compass")) recordEvent("originalSector");
  recordEvent("attempt", "wheel");
  if (level2) announceWheelMathAd();
  offerRecoveryCard("wheel");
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
  clearTimeout(spinTimeout);
  const remaining = pending.endAt - Date.now();
  if (remaining <= 0 || annulmentReason(pending)) {
    finishSpin();
    return;
  }
  const start = state.position;
  const end = start + CONFIG.wheel.WHEEL_TURNS * fullTurn + normalize((pending.position ?? state.position) - start);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const disk = $("disk");
    const timeline = { duration: CONFIG.wheel.SPIN_DURATION_MS, easing: "cubic-bezier(.1,.7,.15,1)", fill: "forwards" };
    const animateRotation = (element, direction) => {
      const rotate = angle => ({ transform: `rotate(${direction * angle}deg)` });
      if (!pending.nearMiss) return element.animate([rotate(start), rotate(end)], timeline);
      const jackpot = end - sectorAngle * CONFIG.wheel.NEAR_MISS_ANGLE;
      return element.animate([
        { ...rotate(start), easing: timeline.easing },
        { ...rotate(jackpot), offset: CONFIG.wheel.NEAR_MISS_OFFSET, easing: "cubic-bezier(.42,0,.28,1)" },
        rotate(end)
      ], { ...timeline, easing: "linear" });
    };
    spinAnimations = [animateRotation(disk, 1)];
    for (const icon of disk.querySelectorAll(".wheel-icon")) {
      spinAnimations.push(animateRotation(icon, -1));
    }
    const elapsed = Math.max(0, CONFIG.wheel.SPIN_DURATION_MS - remaining);
    for (const animation of spinAnimations) animation.currentTime = elapsed;
  }
  spinTimeout = setTimeout(finishSpin, remaining);
}

function initWheel() {
  $("spin").addEventListener("click", spin);
  initCompassWheel(renderWheel);
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => {
      if (state.activeTab === "wheel" && $("spin").clientWidth) renderWheel();
    }).observe($("spin"));
  }
  const disk = $("disk");
  CONFIG.wheel.WHEEL_SECTORS.forEach((kind, index) => {
    const radians = index * sectorAngle * Math.PI / 180;
    let icon;
    if (kind === "device-prize") {
      icon = document.createElement("div");
      const art = new Image();
      art.src = "assets/images/games/icon-device-prize.png";
      art.alt = "iPad и iPhone";
      const label = document.createElement("span");
      label.textContent = "−100%";
      icon.append(art, label);
    } else {
      icon = symbolIcon(kind);
      icon.alt = "";
    }
    icon.className = `wheel-icon legacy-wheel-icon ${kind}`;
    icon.style.left = `${50 + 31 * Math.sin(radians)}%`;
    icon.style.top = `${50 - 31 * Math.cos(radians)}%`;
    disk.append(icon);
  });
}

function cancelWheel() {
  leaveCompassWheel();
  clearTimeout(spinTimeout);
  stopGameSound(wheelSound);
  $("arrow").classList.remove("bounce");
}

export { initWheel, renderWheel, resumeSpin, finishSpin, cancelWheel, setWheelPosition, spin };
