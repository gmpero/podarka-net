import { offerRecoveryCard } from "../cards.js";
import { markAnimation } from "../game-activity.js";
import { settleResult } from "../results.js";
import { recordEvent } from "../achievements.js";
import { BOXES_TEXT, BOX_NEAR_MISS, HAMMER_TEXT } from "../content/games.js";
import { CONFIG } from "../../game.config.js";
import { BOX_LOSS_ITEMS } from "../content.js";
import { $, button } from "../dom.js";
import { pick, randomInt } from "../random.js";
import { refreshChallenge } from "../navigation-hooks.js";
import { state, save } from "../state.js";
import { isPrizeAttempt, postPrizeWin, realJackpot } from "../rules.js";
import { canPlay, debit } from "../economy.js";
import { specialResultLine, challengeResultLine } from "../progression.js";
import { playAudio, effectsEnabled, giftSound } from "../audio.js";
import { victoryActive } from "../victory.js";
import { symbolIcon, symbolName, renderFixedCost } from "../game-ui.js";

const BOX_LOSS_SYMBOLS = ["lose", ...Object.keys(BOX_LOSS_ITEMS)];
let roundToAnimate;

function drawBox(index) {
  if (state.boxes.round || !Number.isInteger(index) || index < 0 || index >= 3 || !debit(CONFIG.boxes.BOX_COST)) return;
  if (effectsEnabled) {
    giftSound.currentTime = 0;
    playAudio(giftSound);
  }
  markAnimation(CONFIG.visuals.BOX_OPEN_MS + CONFIG.visuals.BOX_PRIZE_DELAY_MS + CONFIG.visuals.BOX_PRIZE_MS);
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
  const payout = settleResult("boxes", outcome, CONFIG.boxes.BOX_COST);
  const result = chosen === "hammer" ? HAMMER_TEXT.FOUND : falseJackpot ? "Без выигрыша. " + pick(BOX_NEAR_MISS)
    : item ? "Без выигрыша. " + (specialResultLine("boxes", attempt) ?? pick(item.lines))
    : chosen === "bonus" ? "Без выигрыша. " + challengeResultLine("boxes", "bonus", attempt)
    : challengeResultLine("boxes", outcome, attempt, payout);
  state.boxes.round = { contents: displayed, index, result, outcome };
  recordEvent("attempt", "boxes");
  offerRecoveryCard("boxes");
  save();
  roundToAnimate = state.boxes.round;
  refreshChallenge("boxes");
}

function renderBoxes(play, round) {
  const animateOpening = Boolean(round) && round === roundToAnimate;
  roundToAnimate = undefined;
  const stage = document.createElement("div");
  stage.className = "box-stage";
  const boxes = document.createElement("div");
  boxes.className = "box-grid";
  for (let index = 0; index < 3; index++) {
    const box = button("", "gift-box", () => drawBox(index));
    box.setAttribute("aria-label", BOXES_TEXT.LABEL(index + 1, round ? symbolName(round.contents[index]) : ""));
    const body = new Image();
    body.className = "box-body";
    body.src = "assets/gift-box-body.png";
    body.alt = "";
    const glow = document.createElement("span");
    glow.className = "box-glow";
    glow.setAttribute("aria-hidden", "true");
    const lid = new Image();
    lid.className = "box-lid";
    lid.src = "assets/gift-box-lid.png";
    lid.alt = "";
    box.append(body, glow, lid);
    box.disabled = Boolean(round) || !canPlay(CONFIG.boxes.BOX_COST);
    if (round) {
      box.classList.add("opened");
      if (animateOpening) box.classList.add("opening");
      if (index === round.index) box.classList.add("chosen");
      const prize = symbolIcon(round.contents[index]);
      prize.className = "box-prize";
      box.append(prize);
    }
    boxes.append(box);
  }
  const next = button(BOXES_TEXT.NEXT, "button gold", () => {
    if (victoryActive()) return;
    state.boxes.round = null;
    save();
    refreshChallenge("boxes");
    play.querySelector(".gift-box:not(:disabled)")?.focus({ preventScroll: true });
  });
  next.disabled = !round || victoryActive();
  stage.append(boxes);
  play.replaceChildren(stage, $("challenge-result"), renderFixedCost(CONFIG.boxes.BOX_COST), next);
}

export { renderBoxes, drawBox };
