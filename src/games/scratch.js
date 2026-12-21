import { offerRecoveryCard } from "../cards.js";
import { markAnimation, setScratching } from "../game-activity.js";
import { settleResult } from "../results.js";
import { recordEvent } from "../achievements.js";
import { SCRATCH_TEXT } from "../content/games.js";
import { CONFIG } from "../../game.config.js";
import { $, button } from "../dom.js";
import { pick } from "../random.js";
import { refreshChallenge } from "../navigation-hooks.js";
import { state, save } from "../state.js";
import { activeRoundGame, postPrizeWin, realJackpot, isVictoryActive } from "../rules.js";
import { plannedScratchEvent } from "../scratch-events.js";
import { ROBOT_CHECK } from "../content/robot-check.js";
import { openRobotCheck, robotCheckAvailable } from "../robot-check.js";
import { canPlay, debit } from "../economy.js";
import { challengeResultLine } from "../progression.js";
import { playScratchSound, stopScratchSound } from "../audio.js";
import { symbolIcon, symbolName, renderFixedCost } from "../game-ui.js";
import { LEVEL_SCRATCH } from "../content/level-scratch.js";
import { levelScratchCanClaim, newLevelScratchCard, ordinarySymbols as SCRATCH_SYMBOLS } from "./level-scratch-card.js";
import { claimLevelScratch, discardLevelScratch, revealLevelScratch } from "./level-scratch.js";
import { isFreePlay, isVip, usesLevelTwo } from "../game-variants.js";
import { useNextVersion } from "../cycle-rules.js";
import { EXPANDED_SCRATCH } from "../content/expanded-scratch.js";
import { newExpandedCard } from "./expanded-scratch-card.js";
import { expandedCanReveal, expandedCanClaim, discardExpandedCard, claimExpandedCard, openExpandedStrip, revealExpandedCard } from "./expanded-scratch.js";

function buyScratch() {
  const { round, special } = state.scratch;
  const expanded = isFreePlay(state) || isVip(state);
  const frozen = !expanded && usesLevelTwo(state, "scratch");
  if (frozen && (state.activeTab !== "scratch" || activeRoundGame(state))) return false;
  if (!expanded && !frozen && special?.pendingCheck) return;
  if ((round && !round.result) || !debit(CONFIG.scratch.SCRATCH_COST)) return false;
  if (expanded) useNextVersion(state, "scratch");
  const attempt = ++state.scratch.attempts;
  state.scratch.round = expanded ? newExpandedCard(state, attempt)
    : frozen ? newLevelScratchCard(state, attempt) : newClassicCard(attempt, special);
  save();
  refreshChallenge("scratch");
  return true;
}

function newClassicCard(attempt, special) {
  const outcome = scratchOutcome(attempt);
  const interval = state.storyComplete ? CONFIG.scratch.FALSE_AFTER : CONFIG.scratch.FALSE_BEFORE;
  const fake = outcome === "lose" && attempt % interval === 0;
  const teases = fake ? Math.min(CONFIG.scratch.MATCHES - 1, Math.random() < CONFIG.scratch.SECOND_SYMBOL_CHANCE ? 2 : 1) : 0;
  const symbols = scratchSymbols(attempt, Math.random, outcome, teases);
  const card = { outcome, amount: CONFIG.scratch.SCRATCH_COST, symbols, revealed: [], result: "" };
  if (special) card.countsForSpecial = true;
  return card;
}

function scratchOutcome(attempt, random = Math.random) {
  const event = plannedScratchEvent(state, attempt);
  if (event) return event;
  if (realJackpot(state, random)) return "real";
  const win = "scratch" in state.digits ? postPrizeWin(random) : random() < CONFIG.scratch.SCRATCH_WIN_CHANCE;
  return win ? "win" : "lose";
}

function scratchSymbols(attempt, random = Math.random, outcome = scratchOutcome(attempt, random), teases = 0) {
  const pool = Array.from({ length: CONFIG.scratch.MATCHES - 1 }, () => SCRATCH_SYMBOLS).flat();
  const symbols = Array.from({ length: CONFIG.scratch.CELLS }, () => pool.splice(Math.floor(random() * pool.length), 1)[0]);
  const matches = outcome === "lose" ? teases : CONFIG.scratch.MATCHES;
  if (!matches) return symbols;
  const match = SCRATCH_TEXT.SPECIAL_NAMES[outcome] ? outcome : outcome === "win" ? pick(SCRATCH_SYMBOLS, random) : "jackpot";
  symbols.fill(match, 0, matches);
  for (let index = symbols.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [symbols[index], symbols[other]] = [symbols[other], symbols[index]];
  }
  return symbols;
}

function revealScratch(index, cell) {
  if (state.pendingSpin || state.slot.round?.endAt || state.slot.round?.rewind || isVictoryActive(state)) return;
  const round = state.scratch.round;
  if (!round || round.result || !Number.isInteger(index) || !round.symbols[index] || round.revealed.includes(index)) return;
  const expanded = round.mode === "expanded";
  if (expanded && !expandedCanReveal(round, index)) return;
  const claimWasReady = expanded ? expandedCanClaim(round) : levelScratchCanClaim(round);
  round.revealed.push(index);
  cell.querySelector("canvas")?.remove();
  cell.setAttribute("aria-label", scratchSymbolName(round.symbols[index]));
  if (expanded) {
    revealExpandedCard(round, index, claimWasReady);
    return;
  }
  if (round.mode === "level2") {
    if (!revealLevelScratch(round, index, claimWasReady) && !claimWasReady && levelScratchCanClaim(round)) {
      $("claim-scratch").hidden = false;
      $("challenge-result").textContent = LEVEL_SCRATCH.ready;
    }
    return;
  }
  if (round.revealed.length === round.symbols.length) {
    const special = state.scratch.special;
    if (round.countsForSpecial) special.completed++;
    if (round.outcome === "check") {
      special.pendingCheck = special.checksPassed + 1;
      round.result = SCRATCH_TEXT.CHECK(special.pendingCheck);
    } else if (round.outcome === "license") {
      special.licensed = true;
      special.licenseSoundPending = true;
      round.result = SCRATCH_TEXT.LICENSE;
    } else {
      const payout = settleResult("scratch", round.outcome, round.amount);
      round.result = challengeResultLine("scratch", round.outcome, state.scratch.attempts, payout);
    }
    recordEvent("attempt", "scratch");
    offerRecoveryCard("scratch");
    save();
    refreshChallenge("scratch");
    return;
  }
  save();
}

export function discardScratch(round) {
  if (!round || round !== state.scratch.round || round.result || activeRoundGame(state) !== "scratch") return false;
  if (round.mode === "level2") return discardLevelScratch(round);
  if (round.mode === "expanded") return discardExpandedCard(round);
  // Считаем билет завершённым, но не выдаём его приз и не закрываем сюжетное событие.
  if (round.countsForSpecial && state.scratch.special) state.scratch.special.completed++;
  round.settledOutcome = "lose";
  round.result = LEVEL_SCRATCH.discarded;
  settleResult("scratch", "lose", round.amount);
  recordEvent("attempt", "scratch");
  offerRecoveryCard("scratch");
  save();
  stopScratchSound();
  setScratching(false);
  refreshChallenge("scratch");
  return true;
}

function scratchSymbolName(symbol) {
  return SCRATCH_TEXT.SPECIAL_NAMES[symbol] ?? symbolName(symbol);
}

function scratchSymbol(symbol) {
  if (!SCRATCH_TEXT.SPECIAL_NAMES[symbol]) {
    const icon = symbolIcon(symbol);
    icon.alt = "";
    return icon;
  }
  const icon = document.createElement("span");
  icon.className = "scratch-special-symbol scratch-symbol-" + symbol;
  icon.setAttribute("aria-hidden", "true");
  if (symbol === "license") icon.textContent = "★";
  return icon;
}

function renderScratch(play, round) {
  setScratching(false);
  const stage = document.createElement("div");
  stage.className = "scratch-stage";
  const level2 = usesLevelTwo(state, "scratch");
  const level2Card = round?.mode === "level2";
  const expanded = round?.mode === "expanded";
  const pendingCheck = !level2 && state.scratch.special?.pendingCheck;
  const availableCheck = !level2 && robotCheckAvailable();
  const buy = availableCheck
    ? button(ROBOT_CHECK.START, "button gold", openRobotCheck)
    : button(round?.result ? SCRATCH_TEXT.NEXT : SCRATCH_TEXT.BUY, "button gold", buyScratch);
  buy.id = "buy-scratch";
  buy.disabled = !availableCheck && (Boolean(pendingCheck || (round && !round.result)) || !canPlay(CONFIG.scratch.SCRATCH_COST));
  if (availableCheck) $("challenge-result").textContent = ROBOT_CHECK.PROMPT;
  else if (pendingCheck) $("challenge-result").textContent = SCRATCH_TEXT.CHECK(pendingCheck);
  else if (level2 && !round && canPlay(CONFIG.scratch.SCRATCH_COST)) $("challenge-result").textContent = LEVEL_SCRATCH.description;
  else if (levelScratchCanClaim(round)) $("challenge-result").textContent = LEVEL_SCRATCH.ready;
  else if (level2Card && !round.result) $("challenge-result").textContent = LEVEL_SCRATCH.description;
  if (expanded && !round.result) {
    if (round.kind === "stripes") $("challenge-result").textContent = expandedCanClaim(round) ? LEVEL_SCRATCH.ready
      : round.riskOpened ? EXPANDED_SCRATCH.revealSecond : EXPANDED_SCRATCH.stripesIntro;
    else if (round.kind === "gold") $("challenge-result").textContent = expandedCanClaim(round) ? LEVEL_SCRATCH.ready : EXPANDED_SCRATCH.goldIntro;
    else if (expandedCanClaim(round)) $("challenge-result").textContent = LEVEL_SCRATCH.ready;
  }
  const grid = document.createElement("div");
  grid.className = "scratch-grid";
  if (round?.result) grid.dataset.finished = "true";
  if (expanded) grid.dataset.kind = round.kind;
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", SCRATCH_TEXT.GRID);
  for (let index = 0; index < (round?.symbols.length ?? CONFIG.scratch.CELLS); index++) {
    const symbol = round?.symbols[index];
    const revealed = round?.revealed.includes(index);
    const cell = button("", "scratch-cell", event => {
      if (event.detail === 0 && state.scratch.round === round) revealScratch(index, cell);
    });
    cell.dataset.index = index;
    cell.disabled = !round || Boolean(round.result) ||
      Boolean(expanded && !expandedCanReveal(round, index));
    if (level2Card && round.bombIndex === index && round.blastUntil > Date.now()) cell.classList.add("scratch-burst");
    cell.setAttribute("aria-label", revealed ? scratchSymbolName(symbol) : SCRATCH_TEXT.CELL(index + 1));
    if (symbol) cell.append(scratchSymbol(symbol));
    if (!revealed) cell.append(scratchFoil());
    grid.append(cell);
  }
  bindScratchGesture(grid, round);
  stage.append(grid);
  const cost = renderFixedCost(CONFIG.scratch.SCRATCH_COST);
  if (availableCheck) cost.hidden = true;
  let action = buy;
  if (round && !round.result) {
    action = document.createElement("div");
    action.className = "level-scratch-actions";
    if (level2Card || (expanded && round.manual)) {
      const claim = button(LEVEL_SCRATCH.take, "button green", () =>
        level2Card ? claimLevelScratch(round) : claimExpandedCard(round));
      claim.id = "claim-scratch";
      claim.hidden = !(level2Card ? levelScratchCanClaim(round) : expandedCanClaim(round));
      action.append(claim);
    }
    const discard = button(LEVEL_SCRATCH.discard, "button gold", () => discardScratch(round));
    discard.id = "discard-scratch";
    action.append(discard);
    if (expanded && round.kind === "stripes" && !round.riskOpened && expandedCanClaim(round)) {
      const second = button(EXPANDED_SCRATCH.openSecond, "button gold", () => openExpandedStrip(round));
      second.id = "open-second-strip";
      action.append(second);
    }
  }
  play.replaceChildren(stage, $("challenge-result"), cost, action);
}

function scratchFoil() {
  const foil = document.createElement("canvas");
  foil.width = 120;
  foil.height = 60;
  foil.setAttribute("aria-hidden", "true");
  const context = foil.getContext("2d", { willReadFrequently: true });
  const metal = context.createLinearGradient(0, 0, 120, 60);
  metal.addColorStop(0, "#9c8baa");
  metal.addColorStop(.37, "#ede4f2");
  metal.addColorStop(.55, "#b2a1c0");
  metal.addColorStop(1, "#e6d9ef");
  context.fillStyle = metal;
  context.fillRect(0, 0, 120, 60);
  context.strokeStyle = "#ffffff33";
  for (let x = -60; x < 120; x += 7) {
    context.beginPath();
    context.moveTo(x, 60);
    context.lineTo(x + 60, 0);
    context.stroke();
  }
  context.globalCompositeOperation = "destination-out";
  return foil;
}

function bindScratchGesture(grid, round) {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let lastFeedback = -Infinity;
  let pointerId;
  let previous;
  function scratchFeedback(cell, x, y) {
    const now = performance.now();
    if (now - lastFeedback < CONFIG.scratch.FEEDBACK_MS) return;
    lastFeedback = now;
    markAnimation(CONFIG.scratch.FLAKE_MS);
    playScratchSound();
    if (reducedMotion.matches) return;
    const bounds = cell.getBoundingClientRect();
    const flake = document.createElement("span");
    flake.className = "scratch-flake";
    flake.style.left = `${x - bounds.left}px`;
    flake.style.top = `${y - bounds.top}px`;
    cell.append(flake);
    flake.animate(
      [{ opacity: 1 }, { transform: "translate(9px, -10px) rotate(120deg)", opacity: 0 }],
      CONFIG.scratch.FLAKE_MS
    ).onfinish = () => flake.remove();
  }
  function scratchTo(x, y) {
    if (state.scratch.round !== round || round?.result) return;
    const dx = x - previous.x;
    const dy = y - previous.y;
    const samples = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 7));
    const dirty = new Map();
    for (let sample = 1; sample <= samples; sample++) {
      const px = previous.x + dx * sample / samples;
      const py = previous.y + dy * sample / samples;
      const cell = document.elementFromPoint(px, py)?.closest(".scratch-cell");
      if (!cell || cell.disabled || !grid.contains(cell)) continue;
      // Geometry is stable for the interpolated points of one pointer event.
      if (!dirty.has(cell)) {
        const foil = cell.querySelector("canvas");
        if (!foil) continue;
        dirty.set(cell, { foil, bounds: foil.getBoundingClientRect(), context: foil.getContext("2d") });
      }
      const { foil, bounds, context } = dirty.get(cell);
      context.beginPath();
      context.ellipse(
        (px - bounds.left) * foil.width / bounds.width,
        (py - bounds.top) * foil.height / bounds.height,
        foil.width * 12 / bounds.width,
        foil.height * 12 / bounds.height,
        0, 0, Math.PI * 2
      );
      context.fill();
      if (dx !== 0 || dy !== 0) scratchFeedback(cell, px, py);
    }
    for (const [cell, { foil, context }] of dirty) {
      const { data } = context.getImageData(0, 0, foil.width, foil.height);
      let erased = 0;
      for (let alpha = 3; alpha < data.length; alpha += 4) {
        if (data[alpha] < 64) erased++;
      }
      if (erased >= foil.width * foil.height * CONFIG.scratch.ERASE_FRACTION) revealScratch(Number(cell.dataset.index), cell);
    }
    previous = { x, y };
  }
  grid.addEventListener("pointerdown", event => {
    if (pointerId !== undefined || event.button !== 0 || !event.target.closest(".scratch-cell:not(:disabled)")) return;
    pointerId = event.pointerId;
    setScratching(true);
    grid.setPointerCapture(pointerId);
    previous = { x: event.clientX, y: event.clientY };
    scratchTo(previous.x, previous.y);
  });
  grid.addEventListener("pointermove", event => {
    if (event.pointerId !== pointerId) return;
    scratchTo(event.clientX, event.clientY);
  });
  function finishGesture(event) {
    if (event.pointerId !== pointerId) return;
    pointerId = undefined;
    setScratching(false);
    if (round?.mode === "level2" || round?.mode === "expanded") stopScratchSound();
  }
  grid.addEventListener("pointerup", finishGesture);
  grid.addEventListener("pointercancel", finishGesture);
  grid.addEventListener("lostpointercapture", finishGesture);
}

export { renderScratch, buyScratch, revealScratch, scratchSymbols };
