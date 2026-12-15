import { offerRecoveryCard } from "../cards.js";
import { renderSupportShortcut } from "../chat.js";
import { settleResult } from "../results.js";
import { recordEvent } from "../achievements.js";
import { WHEEL_TEXT } from "../content/games.js";
import { CONFIG } from "../../game.config.js";
import { CONTENT, wheelJackpotHints } from "../content.js";
import { $, button } from "../dom.js";
import { pick } from "../random.js";
import { renderScreen } from "../navigation-hooks.js";
import { fullTurn, sectorAngle, normalize, positionFor, startPosition } from "../wheel-geometry.js";
import { state, save } from "../state.js";
import { wheelOutcome, isPrizeAttempt } from "../rules.js";
import { stakes, canPlay, debit, winPayout } from "../economy.js";
import { specialResultLine, takeNearMiss } from "../progression.js";
import { playWheelSound, stopGameSound, wheelSound } from "../audio.js";
import { renderAttempts, renderRoundNavigation } from "../game-ui.js";

let spinAnimations = [];
let spinTimeout;

function renderWheel() {
  renderRoundNavigation();
  const running = state.pendingSpin !== null;
  const selected = stakes.find((option) => option.id === state.stake);
  $("balance").textContent = state.balance;
  renderAttempts($("attempts"), "wheel", state.pendingSpin?.number ?? state.spinCount);
  renderSupportShortcut();
  for (const [index, element] of [...$("stakes").children].entries()) {
    const option = stakes[index];
    element.setAttribute("aria-pressed", String(option.id === state.stake));
    element.disabled = running || !canPlay(option.amount());
  }
  $("spin").disabled = running || !canPlay(selected.amount());
  const spinLabels = CONTENT.SPIN_BUTTON_LABELS;
  const label = state.jackpotDone ? CONTENT.POST_JACKPOT_SPIN_LABEL : spinLabels[state.spinCount % spinLabels.length];
  $("spin").textContent = running ? WHEEL_TEXT.SPINNING : `${label} · ${selected.amount()} монет`;
  const resultText = running ? WHEEL_TEXT.STOPPING : state.result?.text ?? (!state.cardActivated ? WHEEL_TEXT.NO_CARD : WHEEL_TEXT.CHOOSE);
  if ($("result").textContent !== resultText) $("result").textContent = resultText;
  $("result").dataset.outcome = running ? "" : state.result?.outcome ?? "";
}

function resultText(outcome, stakeId, amount, attempt) {
  const texts = CONTENT.TEXTS;
  const lines = CONTENT.RESULT_LINES.wheel[outcome === "real" ? "win" : outcome];
  if (outcome === "real") return "НАСТОЯЩИЙ ДЖЕКПОТ! +" + winPayout(amount, outcome) + " монет. " + pick(lines);
  if (outcome === "jackpot") return pick([...lines, ...texts.JACKPOT]);
  const special = specialResultLine("wheel", attempt);
  if (outcome === "win") return `Выигрыш: +${winPayout(amount)} монет. ${special ?? pick(lines)}`;
  if (outcome === "bonus") return `Выигрыш: +${CONFIG.wheel.BONUS_COINS} монет. ${pick(lines)}`;
  const classic = state.jackpotDone ? texts.AFTER_JACKPOT
    : stakeId === "all" ? texts.LOSE_ALL
    : [stakeId === "mid" ? texts.LOSE_MID : texts.LOSE_MIN];
  return "Без выигрыша. " + (special ?? pick([...lines, ...classic]));
}

function spin() {
  if (state.pendingSpin) return;
  const option = stakes.find((item) => item.id === state.stake);
  const amount = option.amount();
  if (!canPlay(amount)) return;

  const number = state.spinCount + 1;
  const outcome = wheelOutcome(state, number, option.id);
  const sectors = CONFIG.wheel.WHEEL_SECTORS.flatMap((kind, index) => kind === (outcome === "real" ? "jackpot" : outcome) ? [index] : []);
  const almostJackpot = option.id !== "all" && isPrizeAttempt(state, "wheel", number);
  const nearMiss = almostJackpot || takeNearMiss("wheel", number, outcome);
  let text;
  const hintIndex = state.wheelJackpotHintIndex ?? 0;
  if (almostJackpot && hintIndex < wheelJackpotHints.length) {
    text = "Без выигрыша. " + wheelJackpotHints[hintIndex];
    state.wheelJackpotHintIndex = hintIndex + 1;
  } else {
    text = resultText(outcome, option.id, amount, number);
  }
  const position = nearMiss ? normalize(startPosition + sectorAngle * CONFIG.wheel.NEAR_MISS_ANGLE) : positionFor(pick(sectors));
  if (!debit(amount)) return;
  // Store the debit, outcome and deadline together so a reload cannot reroll a stake.
  state.pendingSpin = {
    amount, number, outcome, position, nearMiss, endAt: Date.now() + CONFIG.wheel.SPIN_DURATION_MS,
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
  stopGameSound(wheelSound);
  const { amount, number, outcome, position, text } = pending;
  settleResult("wheel", outcome, amount);
  if (outcome === "jackpot") {
    state.jackpotDone = true;
    state.nearMissAt ??= {};
    state.nearMissAt.wheel = number + pick(CONFIG.progression.NEAR_MISS_INTERVALS);
  }
  state.spinCount = number;
  state.position = position;
  const line = outcome === "jackpot" ? WHEEL_TEXT.JACKPOT(text, state.digits.wheel)
    : outcome === "lose" && state.balance === 0 ? WHEEL_TEXT.ZERO_BALANCE : text;
  state.result = { outcome, text: line };
  state.pendingSpin = null;
  recordEvent("attempt", "wheel");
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
  if (remaining <= 0) {
    finishSpin();
    return;
  }
  const start = state.position;
  const end = start + CONFIG.wheel.WHEEL_TURNS * fullTurn + normalize(pending.position - start);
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
  const disk = $("disk");
  CONFIG.wheel.WHEEL_SECTORS.forEach((kind, index) => {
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

function cancelWheel() {
  clearTimeout(spinTimeout);
  stopGameSound(wheelSound);
  $("arrow").classList.remove("bounce");
}

export { initWheel, renderWheel, resumeSpin, finishSpin, cancelWheel, setWheelPosition, spin };
