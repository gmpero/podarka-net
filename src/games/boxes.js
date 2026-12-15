import { offerRecoveryCard } from "../cards.js";
import { markAnimation } from "../game-activity.js";
import { settleResult } from "../results.js";
import { recordEvent } from "../achievements.js";
import { BOXES_TEXT, BOX_NEAR_MISS, HAMMER_TEXT } from "../content/games.js";
import { CONFIG } from "../../game.config.js";
import { BOX_LOSS_ITEMS } from "../content.js";
import { $, button } from "../dom.js";
import { pick, randomInt } from "../random.js";
import { refreshChallenge, renderScreen } from "../navigation-hooks.js";
import { state, save } from "../state.js";
import { activeRoundGame, isPrizeAttempt, postPrizeWin, realJackpot } from "../rules.js";
import { canPlay, debit } from "../economy.js";
import { specialResultLine, challengeResultLine } from "../progression.js";
import { playGiftSound } from "../audio.js";
import { symbolIcon, symbolName, renderFixedCost } from "../game-ui.js";

const BOX_LOSS_SYMBOLS = ["lose", ...Object.keys(BOX_LOSS_ITEMS)];
let roundToAnimate;
let openingTimeout;

function startBoxRound() {
  const amount = CONFIG.boxes.BOX_COST;
  if (activeRoundGame(state) || !debit(amount)) return;
  state.boxes.round = { choosing: true, amount };
  save();
  refreshChallenge("boxes");
  $("challenge-play").querySelector(".gift-box:not(:disabled)")?.focus({ preventScroll: true });
}

function resumeBoxOpening() {
  clearTimeout(openingTimeout);
  const round = state.boxes.round;
  const remaining = (round?.openingUntil ?? 0) - Date.now();
  if (remaining <= 0) return;
  openingTimeout = setTimeout(() => {
    if (state.boxes.round !== round) return;
    if (round.openingUntil > Date.now()) resumeBoxOpening();
    else renderScreen();
  }, remaining);
}

function drawBox(index) {
  const round = state.boxes.round;
  if (!round?.choosing || activeRoundGame(state) !== "boxes" || !Number.isInteger(index) || index < 0 || index >= 3) return;
  playGiftSound();
  const visuals = CONFIG.visuals;
  const animationMs = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : Math.max(
    visuals.BOX_OPEN_MS + 200,
    visuals.BOX_GLOW_MS + Math.max(visuals.BOX_GLOW_DELAY_MS, 300),
    visuals.BOX_PRIZE_MS + Math.max(visuals.BOX_PRIZE_DELAY_MS, 400)
  );
  markAnimation(animationMs);
  const attempt = ++state.boxes.attempts;
  const prizes = ["win", "lose", "bonus"];
  const offset = Math.floor(Math.random() * prizes.length);
  const contents = prizes.map((_, i) => prizes[(i + offset) % prizes.length]);
  const falseRange = state.storyComplete ? CONFIG.boxes.FALSE_AFTER : CONFIG.boxes.FALSE_BEFORE;
  if (state.boxes.falseMode !== state.storyComplete) {
    state.boxes.falseMode = state.storyComplete;
    state.boxes.falseAt = attempt - 1 + randomInt(falseRange);
  }
  const falseDue = attempt >= state.boxes.falseAt;
  if (falseDue) state.boxes.falseAt = attempt + randomInt(falseRange);
  if (!state.hammer.earned && attempt >= state.prizeAttempts.boxes) {
    state.hammer = { earned: true, held: true, used: false };
    state.boxes.digitAt = attempt + randomInt(CONFIG.boxes.AFTER_HAMMER);
    contents[index] = "hammer";
  } else if (isPrizeAttempt(state, "boxes", attempt)) contents[index] = "jackpot";
  else if (realJackpot(state)) contents[index] = "real";
  else if ("boxes" in state.digits) {
    const prize = postPrizeWin() ? "win" : pick(["lose", "bonus"]);
    const prizeIndex = contents.indexOf(prize);
    [contents[index], contents[prizeIndex]] = [contents[prizeIndex], contents[index]];
  }
  const chosen = contents[index];
  const outcome = chosen === "bonus" ? "lose" : chosen;
  const falseJackpot = falseDue && outcome === "lose";
  if (falseJackpot) contents[pick(contents.flatMap((_, i) => i === index ? [] : [i]))] = "jackpot";
  const displayed = contents.map(symbol => symbol === "lose" ? pick(BOX_LOSS_SYMBOLS) : symbol);
  const item = BOX_LOSS_ITEMS[displayed[index]];
  const payout = settleResult("boxes", outcome, round.amount);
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

function renderBoxes(play, round) {
  const choosing = Boolean(round?.choosing);
  const opened = Boolean(round?.contents);
  const animateOpening = Boolean(round) && round === roundToAnimate;
  roundToAnimate = undefined;
  const stage = document.createElement("div");
  stage.className = "box-stage";
  const boxes = document.createElement("div");
  boxes.className = "box-grid";
  for (let index = 0; index < 3; index++) {
    const box = button("", "gift-box", () => drawBox(index));
    box.setAttribute("aria-label", BOXES_TEXT.LABEL(index + 1, opened ? symbolName(round.contents[index]) : ""));
    const body = new Image();
    body.className = "box-body";
    body.src = "assets/images/games/gift-box-body.png";
    body.alt = "";
    const glow = document.createElement("span");
    glow.className = "box-glow";
    glow.setAttribute("aria-hidden", "true");
    const lid = new Image();
    lid.className = "box-lid";
    lid.src = "assets/images/games/gift-box-lid.png";
    lid.alt = "";
    box.append(body, glow, lid);
    box.disabled = !choosing;
    if (opened) {
      box.classList.add("opened");
      if (animateOpening) box.classList.add("opening");
      if (index === round.index) box.classList.add("chosen");
      const prize = symbolIcon(round.contents[index]);
      prize.className = "box-prize";
      box.append(prize);
    }
    boxes.append(box);
  }
  const next = button(BOXES_TEXT.START, "button gold", startBoxRound);
  next.disabled = Boolean(activeRoundGame(state)) || !canPlay(CONFIG.boxes.BOX_COST);
  stage.append(boxes);
  const cost = choosing ? round.amount : CONFIG.boxes.BOX_COST;
  play.replaceChildren(stage, $("challenge-result"), renderFixedCost(cost), next);
}

export { renderBoxes, startBoxRound, drawBox, resumeBoxOpening };
