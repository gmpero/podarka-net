import { CONFIG } from "../settings.js";
import { isVip, usesLevelTwo } from "../game-variants.js";
import { cycleOutcome } from "../cycle-rules.js";

const ordinary = ["win", "bonus", "lose", "red-bauble", "green-bauble"];

function arrange(symbols, random) {
  for (let index = symbols.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [symbols[index], symbols[other]] = [symbols[other], symbols[index]];
  }
  return symbols;
}

export function nextScratchKind(random = Math.random) {
  const roll = random();
  return roll < CONFIG.scratch.GOLD_CHANCE ? "gold"
    : roll < CONFIG.scratch.GOLD_CHANCE + CONFIG.scratch.STRIPS_CHANCE ? "stripes" : "standard";
}

export function newExpandedCard(progress, attempt, random = Math.random) {
  const vip = isVip(progress);
  const outcome = vip ? (random() < CONFIG.vip.SCRATCH_WIN_CHANCE ? "win" : "lose") : cycleOutcome(progress, "scratch", attempt, random);
  const jackpot = outcome === "jackpot" || outcome === "real";
  const kind = jackpot ? "standard" : progress.scratch.nextKind ?? nextScratchKind(random);
  const match = jackpot ? "jackpot" : "win";
  const border = CONFIG.scratch.CELLS / 2;
  const level2 = usesLevelTwo(progress, "scratch");
  const pool = ordinary.filter(symbol => outcome === "lose" || symbol !== match);
  let symbols;
  let bomb = false;
  if (kind === "stripes") {
    bomb = outcome === "win" && random() < CONFIG.scratch.STRIPS_BOMB_CHANCE;
    symbols = Array.from({ length: CONFIG.scratch.CELLS }, (_, i) =>
      i < border ? outcome === "win" ? "win" : "lose" : bomb && i === CONFIG.scratch.CELLS - 1 ? "bomb" : "bonus");
  } else {
    const winning = outcome === "lose" ? [] : Array(CONFIG.scratch.MATCHES).fill(match);
    if (!vip && level2 && !jackpot && kind === "standard") winning.push("bomb");
    const fillers = Array.from({ length: CONFIG.scratch.CELLS - winning.length }, (_, i) => pool[i % pool.length]);
    symbols = arrange([...winning, ...fillers], random);
  }
  return {
    mode: "expanded", kind, amount: CONFIG.scratch.SCRATCH_COST, attempt, outcome,
    match, symbols, revealed: [], result: "", manual: level2 || kind !== "standard",
    riskOpened: false,
  };
}

