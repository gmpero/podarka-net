import { CONFIG } from "../settings.js";
import { BOX_LOSS_ITEMS } from "../content.js";
import { pick, randomInt } from "../random.js";

const lossSymbols = Object.keys(BOX_LOSS_ITEMS);
const pairs = [[0, 1], [1, 2], [0, 2]];

function shuffleDuration(attempt, staged) {
  const { SHUFFLE_MS, FAST_SHUFFLE_MS, FAST_SHUFFLE_ATTEMPT } = CONFIG.boxes;
  if (staged && attempt >= CONFIG.boxes.MULTI_FROM) {
    const steps = Math.max(1, FAST_SHUFFLE_ATTEMPT - CONFIG.boxes.MULTI_FROM);
    const remaining = Math.max(0, FAST_SHUFFLE_ATTEMPT - attempt);
    return Math.round(FAST_SHUFFLE_MS * (1 + remaining / steps));
  }
  const progress = Math.min(1, (attempt - 1) / (FAST_SHUFFLE_ATTEMPT - 1));
  return Math.round(SHUFFLE_MS - (SHUFFLE_MS - FAST_SHUFFLE_MS) * progress ** 2);
}

export function newLevelBoxRound(progress, amount, now, reducedMotion) {
  const attempt = progress.boxes.attempts + 1;
  const multiple = attempt >= CONFIG.boxes.MULTI_FROM;
  const hasDigit = "boxes" in progress.digits;
  const sinceJackpot = attempt - (progress.boxes.jackpotAt ?? progress.boxes.attempts);
  const repeatInterval = CONFIG.boxes.REPEAT_JACKPOT_INTERVAL;
  const repeat = hasDigit && sinceJackpot >= repeatInterval && sinceJackpot % repeatInterval === 0;
  const previews = Array.from({ length: 3 }, () => pick(lossSymbols));
  if (!multiple) previews[1] = "win";
  else if (!hasDigit || repeat) previews[1] = hasDigit ? "real" : "jackpot";
  else if (progress.items.owned.timeMachine) previews[randomInt([0, previews.length - 1])] = "win";
  if (multiple && progress.items.unlocked.timeMachine && !progress.items.owned.timeMachine &&
      (attempt - CONFIG.boxes.MULTI_FROM) % CONFIG.boxes.TIME_MACHINE_INTERVAL === 0) previews[0] = "timeMachine";
  return shuffledBoxRound(previews, amount, attempt, multiple, now, reducedMotion);
}

export function vipBoxPrizes(random = Math.random, risk) {
  if (risk === 1) return ["lose", "lose", "lose"];
  const prizes = ["real", "real", "real"];
  if (random() < (risk === undefined ? CONFIG.vip.BOX_RISK_CHANCE : risk * prizes.length)) prizes[Math.floor(random() * prizes.length)] = "lose";
  return prizes;
}

export function shuffledBoxRound(previews, amount, attempt, multiple, now, reducedMotion, staged = true) {
  const orders = [[0, 1, 2]];
  const swaps = randomInt([2, 3]);
  for (let i = 0; i < swaps; i++) {
    const [left, right] = pick(pairs);
    const order = [...orders.at(-1)];
    [order[left], order[right]] = [order[right], order[left]];
    orders.push(order);
  }
  const trick = staged && previews.some(item => item === "jackpot" || item === "real");
  const previewUntil = now + CONFIG.boxes.SHOW_CONTENTS_MS;
  return {
    mode: "level2", attempt, amount, multiple, choosing: true,
    previews, orders, opened: {},
    ...(trick ? { switchAt: now + CONFIG.boxes.SHOW_CONTENTS_MS / 2, decoy: pick(lossSymbols) } : {}),
    previewUntil, shuffleUntil: previewUntil + (reducedMotion ? 0 : shuffleDuration(attempt, staged)),
  };
}

export function levelBoxPhase(round, now = Date.now()) {
  if (now < round.previewUntil) return "preview";
  if (now < round.shuffleUntil) return "shuffle";
  return "ready";
}

export function levelBoxPrize(round, index) {
  return round.previews[round.orders.at(-1)[index]];
}
