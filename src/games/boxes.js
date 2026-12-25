import { offerRecoveryCard } from "../cards.js";
import { markAnimation } from "../game-activity.js";
import { settleResult } from "../results.js";
import { recordEvent } from "../achievements.js";
import { BOXES_TEXT, BOX_NEAR_MISS, GAME_UI_TEXT, HAMMER_TEXT } from "../content/games.js";
import { CONFIG } from "../../game.config.js";
import { BOX_LOSS_ITEMS } from "../content.js";
import { $, button } from "../dom.js";
import { pick, randomInt } from "../random.js";
import { refreshChallenge, renderScreen } from "../navigation-hooks.js";
import { state, save } from "../state.js";
import { activeRoundGame, isPrizeAttempt, postPrizeWin, realJackpot } from "../rules.js";
import { isFreePlay, isVip, usesLevelTwo, vipLossChance } from "../game-variants.js";
import { cycleOutcome, finishCycleRound, useNextVersion } from "../cycle-rules.js";
import { canPlay, credit, debit, winPayout } from "../economy.js";
import { recordRoundStatistics } from "../play-statistics.js";
import { specialResultLine, challengeResultLine } from "../progression.js";
import { playGiftSound } from "../audio.js";
import { symbolIcon, symbolName, renderFixedCost } from "../game-ui.js";
import { LEVEL_BOXES } from "../content/level-boxes.js";
import { findItem } from "../items.js";
import { celebrateJackpot } from "../victory.js";
import { levelBoxPhase, levelBoxPrize, newLevelBoxRound, shuffledBoxRound, vipBoxPrizes } from "./level-box-round.js";

const BOX_LOSS_SYMBOLS = ["lose", ...Object.keys(BOX_LOSS_ITEMS)];
let roundToAnimate;
let openingTimeout;
const boxViews = new WeakMap();

const classicPrizes = ["win", "lose", "bonus"];

// Сохраняем случайный выбор отдельно от старого формата round.
function planClassicBox(attempt) {
  const offset = Math.floor(Math.random() * classicPrizes.length);
  let forced = null;
  if (!state.hammer.earned && attempt >= state.prizeAttempts.boxes) forced = "hammer";
  else if (isPrizeAttempt(state, "boxes", attempt)) forced = "jackpot";
  else if (realJackpot(state)) forced = "real";
  else if ("boxes" in state.digits) forced = postPrizeWin() ? "win" : pick(["lose", "bonus"]);
  return { attempt, offset, forced };
}

function startBoxRound() {
  const amount = CONFIG.boxes.BOX_COST;
  if (activeRoundGame(state) || !debit(amount)) return;
  useNextVersion(state, "boxes");
  const level2 = usesLevelTwo(state, "boxes");
  const now = Date.now();
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (isFreePlay(state) || isVip(state)) {
    const attempt = state.boxes.attempts + 1;
    const vip = isVip(state);
    const planned = vip ? null : cycleOutcome(state, "boxes", attempt);
    const prizes = vip ? vipBoxPrizes(Math.random, vipLossChance(state)) : planned === "jackpot" || planned === "real" ? Array(3).fill(planned)
      : [planned, ...Array.from({ length: 2 }, () => Math.random() < CONFIG.cycles.WIN_CHANCE ? "win" : "lose")];
    if (!vip) {
      const offset = randomInt([0, 2]);
      prizes.push(...prizes.splice(0, offset));
    }
    state.boxes.round = level2
      ? shuffledBoxRound(prizes, amount, attempt, !vip && attempt >= CONFIG.boxes.MULTI_FROM, now, reducedMotion, !vip)
      : { choosing: true, amount, attempt, prizes };
    state.boxes.round.expanded = true;
  } else {
    if (!level2) state.boxes.plan = planClassicBox(state.boxes.attempts + 1);
    if (level2 && "boxes" in state.digits) state.boxes.jackpotAt ??= state.boxes.attempts;
    state.boxes.round = level2 ? newLevelBoxRound(state, amount, now, reducedMotion) : { choosing: true, amount };
  }
  save();
  refreshChallenge("boxes");
  resumeBoxOpening();
  $("challenge-play").querySelector(".gift-box:not(:disabled)")?.focus({ preventScroll: true });
}

function resumeBoxOpening() {
  clearTimeout(openingTimeout);
  const round = state.boxes.round;
  const now = Date.now();
  const deadline = [round?.switchAt, round?.previewUntil, round?.shuffleUntil, round?.openingUntil]
    .filter(value => value > now).sort((a, b) => a - b)[0];
  if (!deadline) return;
  openingTimeout = setTimeout(() => {
    if (state.boxes.round !== round) return;
    if (Date.now() >= deadline) renderScreen();
    resumeBoxOpening();
  }, deadline - now);
}

function boxOpeningDuration() {
  const visuals = CONFIG.visuals;
  return matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : Math.max(
    visuals.BOX_OPEN_MS + 200,
    visuals.BOX_GLOW_MS + Math.max(visuals.BOX_GLOW_DELAY_MS, 300),
    visuals.BOX_PRIZE_MS + Math.max(visuals.BOX_PRIZE_DELAY_MS, 400)
  );
}

function canOpenLevelBox(round, index) {
  const active = activeRoundGame(state);
  return state.activeTab === "boxes" && (!active || active === "boxes" && round.choosing) &&
    !state.items.pending && levelBoxPhase(round) === "ready" && !(index in round.opened) &&
    (round.choosing || round.multiple);
}

const boxResultRank = { lose: 1, neutral: 2, win: 3 };

function recordBoxResult(round, outcome, payout = 0) {
  const statistics = state.global.playStatistics;
  statistics.paid += payout;
  if (outcome === "jackpot" || outcome === "real" || outcome === "jackpotReturn") {
    if (!round.statisticsJackpot) statistics.jackpots++;
    round.statisticsJackpot = true;
    outcome = outcome === "jackpotReturn" ? "neutral" : "win";
  }
  if ((boxResultRank[outcome] ?? 0) <= (boxResultRank[round.statisticsOutcome] ?? 0)) return;
  if (round.statisticsOutcome) recordRoundStatistics(statistics, round.statisticsOutcome, 0, -1);
  round.statisticsOutcome = outcome;
  recordRoundStatistics(statistics, outcome);
}

function drawExpandedBox(round, index) {
  const shuffled = round.mode === "level2";
  if (shuffled ? !canOpenLevelBox(round, index) : !round.choosing || activeRoundGame(state) !== "boxes") return;
  // A guaranteed cycle round stays locked until the second, free choice.
  if (round.switchAt && !Object.keys(round.opened).length) {
    round.opened[index] = round.decoy;
    round.index = index;
    const duration = boxOpeningDuration();
    round.openingUntil = Date.now() + duration;
    save();
    playGiftSound();
    markAnimation(duration);
    roundToAnimate = round;
    refreshChallenge("boxes");
    resumeBoxOpening();
    return;
  }
  const first = round.choosing;
  const outcome = shuffled ? levelBoxPrize(round, index) : round.prizes[index];
  if (shuffled) round.opened[index] = outcome;
  else round.contents = round.prizes;
  round.choosing = false;
  round.index = index;
  round.outcome = outcome;
  const duration = boxOpeningDuration();
  round.openingUntil = Date.now() + duration;
  const repeatedJackpot = !first && (outcome === "jackpot" || outcome === "real");
  const payout = repeatedJackpot ? 0 : settleResult("boxes", outcome, round.amount);
  if (!repeatedJackpot) recordBoxResult(round, outcome, payout);
  round.result = repeatedJackpot ? LEVEL_BOXES.repeat : challengeResultLine("boxes", outcome, round.attempt, payout);
  if (first) {
    state.boxes.attempts = round.attempt;
    finishCycleRound(state, "boxes", round.attempt, outcome);
    recordEvent("attempt", "boxes");
  } else {
    state.boxes.extraOpened++;
    recordEvent(Object.keys(round.opened).length === 3 ? "threeBoxes" : "attempt", "boxes");
  }
  save();
  playGiftSound();
  markAnimation(duration);
  roundToAnimate = round;
  refreshChallenge("boxes");
  resumeBoxOpening();
}

function drawLevelBox(round, index) {
  if (!canOpenLevelBox(round, index)) return;
  const first = round.choosing;
  const firstExtra = !first && Object.keys(round.opened).length === 1 && !state.boxes.secondOpened;
  const animationMs = boxOpeningDuration();
  // Swap identities only on a first pick that would reveal the jackpot.
  if (first && round.switchAt && ["jackpot", "real"].includes(levelBoxPrize(round, index))) {
    const order = round.orders.at(-1);
    const other = order.indexOf(0);
    [order[index], order[other]] = [order[other], order[index]];
  }
  const prize = levelBoxPrize(round, index);
  const priorJackpot = Object.values(round.opened).some(item => item === "jackpot" || item === "real");
  round.choosing = false;
  round.opened[index] = prize;
  round.index = index;
  round.openingUntil = Date.now() + animationMs;
  round.outcome = prize === "win" || prize === "jackpot" || prize === "real" ? prize : "lose";
  if (first) state.boxes.attempts = round.attempt;
  else state.boxes.extraOpened = (state.boxes.extraOpened ?? 0) + 1;
  if (prize === "timeMachine") {
    findItem(state, prize);
    round.result = firstExtra ? LEVEL_BOXES.second + " " + LEVEL_BOXES.found : LEVEL_BOXES.found;
  } else if (prize === "jackpot" && !("boxes" in state.digits) && !priorJackpot) {
    const payout = winPayout(round.amount, "real");
    state.boxes.jackpotAt = round.attempt;
    const paid = settleResult("boxes", "jackpot", round.amount);
    recordBoxResult(round, "jackpot", paid + credit(payout - paid));
    const message = Object.keys(round.opened).length === 3 ? LEVEL_BOXES.jackpot : "Джекпот!";
    round.result = `${message} Цифра подарка: ${state.digits.boxes}. +${payout} монет.`;
  } else if (prize === "real" || prize === "jackpot") {
    recordBoxResult(round, "jackpotReturn");
    if (!priorJackpot) {
      credit(round.amount);
      celebrateJackpot("boxes", "real", round.amount);
    }
    round.result = LEVEL_BOXES.repeat;
  } else if (prize === "win") {
    const payout = settleResult("boxes", "win", round.amount);
    recordBoxResult(round, "win", payout);
    round.result = `Выигрыш: +${payout} монет.`;
  } else if (firstExtra) {
    round.result = LEVEL_BOXES.second;
  } else {
    round.result = "Без выигрыша. " + pick(BOX_LOSS_ITEMS[prize].lines);
  }
  if (round.outcome === "lose" && prize !== "timeMachine") recordBoxResult(round, "lose");
  if (!first && Object.keys(round.opened).length === 2) state.boxes.secondOpened = true;
  if (first) recordEvent("attempt", "boxes");
  else recordEvent(Object.keys(round.opened).length === 3 ? "threeBoxes" : "attempt", "boxes");
  save();
  playGiftSound();
  markAnimation(animationMs);
  roundToAnimate = round;
  if (!animationMs && state.items.pending) renderScreen();
  else refreshChallenge("boxes");
  resumeBoxOpening();
}

function drawBox(index) {
  const round = state.boxes.round;
  if (!round || !Number.isInteger(index) || index < 0 || index >= 3) return;
  if (round.expanded) {
    drawExpandedBox(round, index);
    return;
  }
  if (round.mode === "level2") {
    drawLevelBox(round, index);
    return;
  }
  if (!round.choosing || activeRoundGame(state) !== "boxes") return;
  playGiftSound();
  const animationMs = boxOpeningDuration();
  markAnimation(animationMs);
  const attempt = ++state.boxes.attempts;
  const saved = state.boxes.plan;
  const valid = saved?.attempt === attempt && Number.isInteger(saved.offset) && classicPrizes[saved.offset] &&
    [null, ...classicPrizes, "hammer", "jackpot", "real"].includes(saved.forced);
  const { offset, forced } = valid ? saved : planClassicBox(attempt);
  delete state.boxes.plan;
  const contents = classicPrizes.map((_, i) => classicPrizes[(i + offset) % classicPrizes.length]);
  const falseRange = state.storyComplete ? CONFIG.boxes.FALSE_AFTER : CONFIG.boxes.FALSE_BEFORE;
  if (state.boxes.falseMode !== state.storyComplete) {
    state.boxes.falseMode = state.storyComplete;
    state.boxes.falseAt = attempt - 1 + randomInt(falseRange);
  }
  const falseDue = attempt >= state.boxes.falseAt;
  if (falseDue) state.boxes.falseAt = attempt + randomInt(falseRange);
  if (forced === "hammer") {
    state.hammer = { earned: true, held: true, used: false };
    state.boxes.digitAt = attempt + randomInt(CONFIG.boxes.AFTER_HAMMER);
    contents[index] = "hammer";
  } else if (forced === "jackpot" || forced === "real") contents[index] = forced;
  else if (forced) {
    const prizeIndex = contents.indexOf(forced);
    [contents[index], contents[prizeIndex]] = [contents[prizeIndex], contents[index]];
  }
  const chosen = contents[index];
  const outcome = chosen === "bonus" ? "lose" : chosen;
  const falseJackpot = falseDue && outcome === "lose";
  if (falseJackpot) contents[pick(contents.flatMap((_, i) => i === index ? [] : [i]))] = "jackpot";
  const displayed = contents.map(symbol => symbol === "lose" ? pick(BOX_LOSS_SYMBOLS) : symbol);
  const item = BOX_LOSS_ITEMS[displayed[index]];
  const payout = settleResult("boxes", outcome, round.amount);
  recordBoxResult(round, outcome, payout);
  const result = chosen === "hammer" ? HAMMER_TEXT.FOUND : falseJackpot ? "Без выигрыша. " + pick(BOX_NEAR_MISS)
    : item ? "Без выигрыша. " + (specialResultLine("boxes", attempt) ?? pick(item.lines))
    : chosen === "bonus" ? "Без выигрыша. " + challengeResultLine("boxes", "bonus", attempt)
    : challengeResultLine("boxes", outcome, attempt, payout);
  state.boxes.round = { contents: displayed, index, result, outcome, openingUntil: Date.now() + animationMs };
  recordEvent("attempt", "boxes");
  offerRecoveryCard("boxes");
  save();
  roundToAnimate = state.boxes.round;
  refreshChallenge("boxes");
  resumeBoxOpening();
}

function createBoxView(play) {
  const stage = document.createElement("div");
  stage.className = "box-stage";
  const boxes = document.createElement("div");
  boxes.className = "box-grid";
  const entries = Array.from({ length: 3 }, (_, index) => {
    const box = button("", "gift-box", () => drawBox(index));
    const body = new Image();
    body.className = "box-body";
    body.src = "assets/images/games/box-body.png";
    body.alt = "";
    const glow = document.createElement("span");
    glow.className = "box-glow";
    glow.setAttribute("aria-hidden", "true");
    const lid = new Image();
    lid.className = "box-lid";
    lid.src = "assets/images/games/box-lid.png";
    lid.alt = "";
    box.append(body, glow, lid);
    boxes.append(box);
    return { box };
  });
  const next = button(BOXES_TEXT.START, "button gold", startBoxRound);
  stage.append(boxes);
  const result = $("challenge-result");
  const cost = renderFixedCost(CONFIG.boxes.BOX_COST);
  play.replaceChildren(stage, result, cost, next);
  const view = { stage, boxes, entries, next, result, cost };
  boxViews.set(play, view);
  return view;
}

function renderBoxes(play, round) {
  const previous = boxViews.get(play);
  const view = previous?.stage.parentNode === play ? previous : createBoxView(play);
  const { entries, boxes, next, result, cost } = view;
  const now = Date.now();
  const level2 = round?.mode === "level2";
  const phase = level2 ? levelBoxPhase(round, now) : "";
  const choosing = Boolean(round?.choosing);
  if (round && round === roundToAnimate) {
    view.openingRound = round;
    roundToAnimate = undefined;
  }
  const opening = Boolean(round && view.openingRound === round && round.openingUntil > now);
  if (!opening) view.openingRound = undefined;
  entries.forEach((entry, index) => {
    const { box } = entry;
    const preview = round?.switchAt && index === 0
      ? (now < round.switchAt ? "timeMachine" : round.decoy) : round?.previews?.[index];
    const symbol = level2 ? (phase === "preview" ? preview : round.opened[index]) : round?.contents?.[index];
    box.setAttribute("aria-label", BOXES_TEXT.LABEL(index + 1, symbol ? symbolName(symbol) : ""));
    box.disabled = level2 ? !canOpenLevelBox(round, index) : !choosing;
    box.classList.toggle("opened", Boolean(symbol));
    box.classList.toggle("opening", Boolean(symbol && opening && (!level2 || index === round.index)));
    box.classList.toggle("chosen", Boolean(symbol && index === round.index));
    if (symbol && entry.symbol !== symbol) {
      entry.prize?.remove();
      entry.prize = symbolIcon(symbol);
      entry.prize.className = "box-prize";
      entry.symbol = symbol;
      box.append(entry.prize);
    }
    if (entry.prize) entry.prize.hidden = !symbol;
  });
  next.disabled = Boolean(activeRoundGame(state)) || !canPlay(CONFIG.boxes.BOX_COST);
  if (level2 && choosing) {
    result.textContent = round.expanded && round.switchAt && Object.keys(round.opened).length
      ? LEVEL_BOXES.freeChoice : LEVEL_BOXES.milestones[round.attempt] ??
      (phase === "preview" ? LEVEL_BOXES.preview : phase === "shuffle" ? LEVEL_BOXES.shuffle : result.textContent);
  } else if (usesLevelTwo(state, "boxes") && !round) {
    result.textContent = state.balance < CONFIG.boxes.BOX_COST ? result.textContent : LEVEL_BOXES.description;
  }
  const costText = GAME_UI_TEXT.COST(choosing ? round.amount : CONFIG.boxes.BOX_COST);
  if (cost.textContent !== costText) cost.textContent = costText;
  if (phase === "shuffle" && view.shufflingRound !== round) animateLevelShuffle(boxes, round);
  view.shufflingRound = phase === "shuffle" ? round : undefined;
}

function animateLevelShuffle(boxes, round) {
  const [first, second] = boxes.children;
  if (!first.animate) return;
  const step = second.offsetLeft - first.offsetLeft;
  const elapsed = Date.now() - round.previewUntil;
  const swaps = round.orders.length - 1;
  for (const [index, box] of Array.from(boxes.children).entries()) {
    const identity = round.orders.at(-1)[index];
    const positions = round.orders.map(order => order.indexOf(identity));
    const frames = [];
    for (let i = 0; i < positions.length - 1; i++) {
      const from = positions[i] - index;
      const to = positions[i + 1] - index;
      frames.push({ transform: `translateX(${from * step}px)`, offset: i / swaps });
      frames.push({
        transform: `translate(${(from + to) * step / 2}px, ${Math.sign(to - from) * 22}px)`,
        offset: (i + .5) / swaps,
      });
    }
    frames.push({ transform: "none", offset: 1 });
    box.animate(frames, { duration: round.shuffleUntil - round.previewUntil, easing: "linear" }).currentTime = elapsed;
  }
}

export { renderBoxes, startBoxRound, drawBox, resumeBoxOpening };
