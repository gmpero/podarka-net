import { CONFIG } from "../settings.js";
import { LEVEL_SCRATCH } from "../content/level-scratch.js";
import { EXPANDED_SCRATCH } from "../content/expanded-scratch.js";
import { isVip } from "../game-variants.js";
import { finishCycleRound } from "../cycle-rules.js";
import { nextScratchKind } from "./expanded-scratch-card.js";
import { settleResult } from "../results.js";
import { recordEvent } from "../achievements.js";
import { state, save } from "../state.js";
import { playEffect, stopScratchSound } from "../audio.js";
import { setScratching } from "../game-activity.js";
import { refreshChallenge } from "../navigation-hooks.js";

function firstStripReady(round) {
  return round.revealed.filter(index => index < round.symbols.length / 2).length === round.symbols.length / 2;
}

export function expandedCanReveal(round, index) {
  return round.kind !== "stripes" || index < round.symbols.length / 2 || round.riskOpened;
}

export function expandedCanClaim(round) {
  if (round.mode !== "expanded" || !round.manual || round.result || round.outcome === "lose") return false;
  if (round.kind === "stripes") return firstStripReady(round) && (!round.riskOpened || round.revealed.length === round.symbols.length);
  return round.revealed.filter(index => round.symbols[index] === round.match).length >= CONFIG.scratch.MATCHES;
}

function finishExpandedCard(round, outcome, text) {
  const multiplier = round.kind === "gold" ? CONFIG.scratch.GOLD_MULTIPLIER
    : round.kind === "stripes" && round.riskOpened ? CONFIG.scratch.STRIPS_MULTIPLIER : 1;
  const payout = settleResult("scratch", outcome, round.amount, multiplier);
  round.result = text ?? EXPANDED_SCRATCH.done(payout);
  round.settledOutcome = outcome;
  finishCycleRound(state, "scratch", round.attempt, outcome);
  state.scratch.nextKind = state.cycleJackpots?.scratch === round.attempt + 1 && !isVip(state) ? "standard" : nextScratchKind();
  recordEvent("attempt", "scratch");
  save();
  stopScratchSound();
  setScratching(false);
  refreshChallenge("scratch");
}

export function discardExpandedCard(round) {
  if (round !== state.scratch.round || round?.mode !== "expanded" || round.result) return false;
  finishExpandedCard(round, "lose", LEVEL_SCRATCH.discarded);
  return true;
}

export function claimExpandedCard(round) {
  if (state.scratch.round === round && expandedCanClaim(round)) finishExpandedCard(round, round.outcome);
}

export function openExpandedStrip(round) {
  if (state.scratch.round !== round || round.kind !== "stripes" || round.riskOpened || !expandedCanClaim(round)) return;
  round.riskOpened = true;
  save();
  refreshChallenge("scratch");
}

export function revealExpandedCard(round, index, wasReady) {
  if (round.symbols[index] === "bomb") {
    if (wasReady || (round.kind === "stripes" && round.outcome === "win")) {
      state.scratch.level2LostPrizes = (state.scratch.level2LostPrizes ?? 0) + 1;
    }
    playEffect("robot-bomb");
    finishExpandedCard(round, "lose", EXPANDED_SCRATCH.bomb);
  } else if (round.outcome === "lose" && (round.revealed.length === round.symbols.length ||
      round.kind === "stripes" && firstStripReady(round))) {
    finishExpandedCard(round, "lose", EXPANDED_SCRATCH.lost);
  } else if (!round.manual && round.revealed.length === round.symbols.length) {
    finishExpandedCard(round, round.outcome);
  } else {
    save();
    if (!wasReady && expandedCanClaim(round)) {
      stopScratchSound();
      refreshChallenge("scratch");
    }
  }
}
