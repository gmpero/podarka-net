import { offerRecoveryCard, relocateSlotRecoveryCards } from "../cards.js";
import { markAnimation } from "../game-activity.js";
import { settleResult } from "../results.js";
import { recordEvent } from "../achievements.js";
import { SLOT_TEXT, VALERA_TEXT, VALERA_HITS } from "../content/games.js";
import { CONFIG } from "../../game.config.js";
import { SLOT_SYMBOLS } from "../content.js";
import { $, button, reconcileChildren } from "../dom.js";
import { pick } from "../random.js";
import { renderScreen, refreshChallenge } from "../navigation-hooks.js";
import { state, save } from "../state.js";
import { isArmoredSlot, slotOutcome } from "../rules.js";
import { selectedStake, debit, forfeitBalance } from "../economy.js";
import { challengeResultLine, takeNearMiss } from "../progression.js";
import { playSlotSound, stopGameSound, slotSound, playEffect } from "../audio.js";
import { victoryActive } from "../victory.js";
import { renderStakeControls, symbolIcon } from "../game-ui.js";
import { WARNING, DEFENSE_ACTIVE } from "../content/valera-ads.js";
import { showValeraAds, clearValeraAds } from "../valera-ads.js";
import { startScratchEvents } from "../scratch-events.js";
import { ADBLOCK_TEXT } from "../content/adblock.js";
import { ARMORED_CABINET_IMAGE } from "../content/armored-valera.js";
import { armoredIntroPending, armoredPresentation, stopArmoredIntro, strikeArmoredValera, updateArmoredIntro } from "./armored-valera.js";
import { armoredNearMiss, cancelRewind, clearTimeMachineGreeting, renderTimeMachineReel, resumeRewind, timeMachineControl, timeMachineLine } from "./time-machine.js";
import { isFreePlay, isVip } from "../game-variants.js";
import { cycleOutcome, finishCycleRound, rescheduleCycleJackpot, useNextVersion } from "../cycle-rules.js";

let challengeTimeout;
let slotAnimation;
let spinningRound;
let strikes = 0;
let hitLine = "";
const slotViews = new WeakMap();
const initialSymbols = ["carrot", "banana", "red-bauble"];
const SLOT_REEL_SYMBOLS = Object.keys(SLOT_SYMBOLS);
const SLOT_WIN_SYMBOLS = SLOT_REEL_SYMBOLS.filter(symbol => symbol !== "bomb");
const SLOT_NEAR_MISS_SYMBOLS = SLOT_REEL_SYMBOLS.filter(symbol => symbol !== "jackpot");

function currentStrikes() {
  return state.slot.adDefense?.strikes ?? strikes;
}

function createSlotView(play) {
  const stage = document.createElement("div");
  stage.className = "slot-stage";
  const cabinet = document.createElement("div");
  cabinet.className = "slot-cabinet";
  const view = { stage, cabinet, reelEntries: [] };
  cabinet.addEventListener("click", () => { if (view.canStrike) strikeSlot(); });
  cabinet.addEventListener("keydown", event => {
    if (!view.canStrike || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    if (!event.repeat || !view.armored) strikeSlot();
  });
  const cabinetSprite = new Image();
  cabinetSprite.className = "slot-cabinet-sprite";
  cabinetSprite.alt = "";
  cabinetSprite.width = 1122;
  cabinetSprite.height = 1402;
  const reels = document.createElement("div");
  reels.className = "slot-reels";
  const faces = initialSymbols.map(() => {
    const face = document.createElement("div");
    face.className = "reel-face";
    return face;
  });
  reels.append(...faces);
  const sparks = document.createElement("span");
  sparks.className = "armored-sparks";
  sparks.setAttribute("aria-hidden", "true");
  const cracks = new Image();
  cracks.className = "slot-cracks";
  cracks.alt = "";
  const hammer = symbolIcon("hammer");
  hammer.className = "held-hammer";
  const options = document.createElement("div");
  const spinButton = button("", "button gold", spinSlot);
  stage.append(cabinet);
  Object.assign(view, { cabinetSprite, reels, faces, sparks, cracks, hammer, options, spinButton });
  play.replaceChildren(stage, $("challenge-result"), options, spinButton);
  slotViews.set(play, view);
  return view;
}

function renderSlot(play, round) {
  const armored = isArmoredSlot(state);
  if (armored) updateArmoredIntro();
  const armor = armored ? armoredPresentation() : {};
  const previous = slotViews.get(play);
  const view = previous?.stage.parentNode === play ? previous : createSlotView(play);
  const { stage, cabinet, cabinetSprite, reels, sparks, cracks, hammer, options, spinButton } = view;
  const hits = armored ? 0 : currentStrikes();
  const damage = CONFIG.slot.DAMAGE_HITS.filter(limit => hits >= limit).length;
  const destroyed = !isFreePlay(state) && hits >= CONFIG.slot.DAMAGE_HITS[2];
  const defense = armored ? null : state.slot.adDefense;
  const locked = Boolean(defense?.active);
  const rewindLocked = Boolean(round?.rewindSelecting || round?.rewind);
  const spinLocked = locked || Boolean(defense?.installed) || (armored && armoredIntroPending()) || rewindLocked;
  view.armored = armored;
  view.canStrike = state.hammer.held && !round?.endAt && !destroyed && !locked && !rewindLocked && !(armored && spinLocked);
  cabinet.dataset.damage = String(damage);
  cabinet.classList.toggle("armored", armored);
  if (armor.impact && view.impact && view.impact !== armor.impact) {
    cabinet.classList.remove("armored-impact");
    sparks.remove();
    // Let the browser finish the previous impact before starting the next one.
    void cabinet.offsetWidth;
  }
  cabinet.classList.toggle("armored-impact", Boolean(armor.impact));
  view.impact = armor.impact;
  if (view.canStrike) {
    cabinet.setAttribute("role", "button");
    cabinet.setAttribute("aria-label", "Ударить Валеру");
    cabinet.tabIndex = 0;
  } else {
    cabinet.removeAttribute("role");
    cabinet.removeAttribute("aria-label");
    cabinet.removeAttribute("tabindex");
  }
  const sprite = armored ? ARMORED_CABINET_IMAGE
    : destroyed ? "assets/images/games/slot-cabinet-destroyed.png" : "assets/images/games/slot-cabinet.png";
  if (view.sprite !== sprite) {
    view.sprite = sprite;
    cabinetSprite.src = sprite;
  }
  if ((damage === 1 || damage === 2) && view.damage !== damage) {
    cracks.src = damage === 2 ? "assets/images/games/slot-cracks-heavy.png" : "assets/images/games/slot-cracks-light.png";
  }
  view.damage = damage;
  hammer.classList.toggle("hammer-wiggle", Boolean(armor.hammerWiggle));
  const layers = [cabinetSprite];
  if (armor.impact) layers.push(sparks);
  if (!destroyed) layers.push(reels);
  if (damage === 1 || damage === 2) layers.push(cracks);
  if (state.hammer.held) layers.push(hammer);
  reconcileChildren(cabinet, layers);
  renderStakeControls(options, state.slot, spinButton, amount => round?.endAt ? SLOT_TEXT.SPINNING : SLOT_TEXT.SPIN(amount),
    spinLocked || destroyed, round?.endAt ? round : null);
  if (defense?.installed && !defense.returnLineShown && $("startup-loader").hidden) {
    defense.returnLineShown = true;
    hitLine = "Валера: " + ADBLOCK_TEXT.VALERA_RETURN;
    save();
  }
  const line = armored ? (armor.line ? "Валера: " + armor.line : "") :
    locked ? "Валера: " + DEFENSE_ACTIVE : hitLine || (defense?.installed ? "Валера: " + ADBLOCK_TEXT.VALERA_REFUSES : "");
  if (line) {
    $("challenge-result").textContent = line;
    $("challenge-result").dataset.outcome = "";
  }
  const clockLine = timeMachineLine(round, armoredIntroPending());
  if (clockLine) {
    $("challenge-result").textContent = clockLine;
    $("challenge-result").dataset.outcome = "";
  }
  view.timeMachine = timeMachineControl(round, view.timeMachine);
  reconcileChildren(stage, view.timeMachine ? [cabinet, view.timeMachine] : [cabinet]);
  if (locked) showValeraAds();
  else clearValeraAds();
  if (!round?.endAt) {
    stopReelRendering();
    view.faces.forEach(face => face.classList.remove("spinning"));
    drawReels(view, round, round?.symbols ?? initialSymbols);
  } else if (spinningRound !== round || view !== previous) {
    startReelRendering(view, round);
  }
}

function drawReels(view, round, symbols) {
  view.faces.forEach((_, index) => drawReel(view, round, index, symbols[index] ?? initialSymbols[index]));
}

function drawReel(view, round, index, symbol) {
  const previous = view.reelEntries[index];
  const entry = renderTimeMachineReel(round, symbol, index, previous);
  if (entry.node !== previous?.node) view.faces[index].replaceChildren(entry.node);
  view.reelEntries[index] = entry;
}

function drawNearMissReveal(view, round, index, symbol, remaining) {
  const duration = Math.min(CONFIG.slot.REPLACEMENT_MS, CONFIG.slot.REVEAL_MS);
  const elapsed = CONFIG.slot.REVEAL_MS - remaining;
  if (elapsed >= duration) {
    drawReel(view, round, index, symbol);
    return;
  }
  const strip = document.createElement("span");
  strip.className = "near-miss-strip";
  strip.style.setProperty("--near-miss-duration", `${duration}ms`);
  strip.style.setProperty("--near-miss-delay", `${-elapsed}ms`);
  strip.append(symbolIcon("jackpot"), symbolIcon(symbol));
  view.faces[index].replaceChildren(strip);
  view.reelEntries[index] = { node: strip, mode: round, symbol };
}

function startReelRendering(view, round) {
  stopReelRendering();
  spinningRound = round;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const symbols = round.symbols ?? initialSymbols;
  const nearMissIndex = round.nearMiss && !reducedMotion &&
    symbols.filter(symbol => symbol === "jackpot").length === view.faces.length - 1
    ? symbols.findIndex(symbol => symbol !== "jackpot")
    : -1;
  const stopGap = Math.min(CONFIG.slot.REEL_MS, CONFIG.slot.SPIN_MS / view.faces.length);
  const stopOffsets = view.faces.map((_, index) => {
    if (nearMissIndex >= 0) return CONFIG.slot.PREVIEW_MS;
    return reducedMotion ? 0 : (view.faces.length - 1 - index) * stopGap;
  });
  const stopped = new Set();
  let revealed = false;
  const updateReels = () => {
    if (document.hidden) return;
    const remaining = round.endAt - Date.now();
    view.faces.forEach((face, index) => {
      if (stopped.has(index)) return;
      const moving = remaining > stopOffsets[index];
      face.classList.toggle("spinning", moving);
      if (moving) {
        drawReel(view, round, index, reducedMotion ? initialSymbols[index] : pick(SLOT_REEL_SYMBOLS));
      } else {
        stopped.add(index);
        const preview = index === nearMissIndex && remaining > CONFIG.slot.REVEAL_MS;
        if (index !== nearMissIndex || preview) drawReel(view, round, index, preview ? "jackpot" : symbols[index] ?? initialSymbols[index]);
      }
    });
    if (!revealed && nearMissIndex >= 0 && remaining <= CONFIG.slot.REVEAL_MS) {
      revealed = true;
      drawNearMissReveal(view, round, nearMissIndex, symbols[nearMissIndex], remaining);
    }
  };
  updateReels();
  slotAnimation = setInterval(updateReels, nearMissIndex >= 0 ? CONFIG.slot.FAST_REEL_MS : CONFIG.slot.REEL_MS);
}

function spinSlot() {
  let armored = isArmoredSlot(state);
  const cycle = isFreePlay(state);
  const vip = isVip(state);
  const defense = armored ? null : state.slot.adDefense;
  if (defense?.active || defense?.installed || (!cycle && !armored && currentStrikes() >= CONFIG.slot.DAMAGE_HITS[2]) ||
      (armored && ((!cycle && !vip && !state.slot.armored) || armoredIntroPending())) ||
      state.slot.round?.rewind || state.slot.round?.rewindSelecting ||
      state.slot.round?.endAt) return;
  const option = selectedStake(state.slot);
  const { amount } = option;
  if (!debit(amount)) return;
  if (useNextVersion(state, "slot")) armored = isArmoredSlot(state);
  hitLine = "";
  if (armored) {
    clearTimeMachineGreeting();
    if (state.slot.armored) state.slot.armored.lastHitLine = null;
  }
  const attempt = ++state.slot.attempts;
  const planned = vip ? "real" : cycle ? cycleOutcome(state, "slot", attempt) : null;
  const armorSymbols = armored && (!planned || planned === "lose") ? armoredNearMiss(attempt) : null;
  const outcome = planned ?? (armorSymbols ? "lose" : slotOutcome(state, attempt, option.id));
  const nearMiss = armored ? Boolean(armorSymbols) : takeNearMiss("slot", attempt, outcome);
  state.slot.round = {
    amount, outcome, nearMiss, endAt: Date.now() + (nearMiss ? CONFIG.slot.NEAR_MISS_MS : CONFIG.slot.SPIN_MS),
    symbols: armorSymbols ?? (nearMiss ? ["jackpot", "jackpot", pick(SLOT_NEAR_MISS_SYMBOLS)] : outcome === "lose"
      ? [pick(SLOT_REEL_SYMBOLS), pick(SLOT_REEL_SYMBOLS), pick(SLOT_REEL_SYMBOLS)]
      : Array(3).fill(outcome === "jackpot" || outcome === "real" ? "jackpot" : pick(SLOT_WIN_SYMBOLS)))
  };
  const symbols = state.slot.round.symbols;
  if (nearMiss && !armored) {
    const changedIndex = pick([0, 1, 2]);
    [symbols[changedIndex], symbols[2]] = [symbols[2], symbols[changedIndex]];
  }
  if (outcome === "lose" && symbols.every(symbol => symbol === symbols[0])) {
    symbols[2] = pick(SLOT_REEL_SYMBOLS.filter(symbol => symbol !== symbols[0]));
  }
  save();
  playSlotSound();
  refreshChallenge("slot");
  resumeChallengeAnimation();
}

function cancelChallengeAnimation() {
  cancelRewind();
  clearTimeout(challengeTimeout);
  stopReelRendering();
  stopGameSound(slotSound);
}

function resumeChallengeAnimation() {
  const round = state.slot.round;
  if (round?.rewind) {
    resumeRewind();
    return;
  }
  if (!round?.endAt) return;
  clearTimeout(challengeTimeout);
  challengeTimeout = setTimeout(() => {
    if (state.slot.round !== round || !round.endAt) return;
    stopReelRendering();
    stopGameSound(slotSound);
    delete round.endAt;
    const paid = settleResult("slot", round.outcome, round.amount);
    round.statisticsPaid = paid;
    round.result = "Валера: " + challengeResultLine("slot", round.outcome, state.slot.attempts, paid);
    round.paid = paid;
    finishCycleRound(state, "slot", state.slot.attempts, round.outcome);
    recordEvent("attempt", "slot");
    offerRecoveryCard("slot");
    save();
    renderScreen();
  }, Math.max(0, round.endAt - Date.now()));
}

function stopReelRendering() {
  clearInterval(slotAnimation);
  spinningRound = undefined;
}

function strikeSlot() {
  if (state.activeTab !== "slot" || !state.hammer.held || state.slot.round?.endAt || state.pendingSpin || victoryActive()) return;
  if (state.slot.round?.rewind || state.slot.round?.rewindSelecting) return;
  if (isArmoredSlot(state)) {
    strikeArmoredValera();
    return;
  }
  const defense = state.slot.adDefense;
  if (defense?.active) return;
  const total = CONFIG.slot.DAMAGE_HITS[2];
  strikes = currentStrikes() + 1;
  state.global.playStatistics.hits++;
  const phrase = VALERA_HITS[Math.floor((strikes - 1) * (VALERA_HITS.length - 1) / (total - 1))];
  hitLine = "Валера: " + (strikes === CONFIG.valeraAds.WARNING_HIT ? WARNING : phrase);
  if (defense) defense.strikes = strikes < total ? strikes : null;
  else if (!isFreePlay(state) && strikes === CONFIG.valeraAds.ACTIVATE_HIT) {
    state.slot.adDefense = { active: true, strikes };
    startScratchEvents(state);
    relocateSlotRecoveryCards();
  }
  playEffect(strikes >= total ? "valera-break" : "hit");
  markAnimation(CONFIG.slot.SHAKE_MS);
  if (strikes >= total) {
    if (isFreePlay(state)) {
      strikes = 0;
      if (!("slot" in state.digits)) {
        settleResult("slot", "jackpot", 0);
        state.global.playStatistics.jackpots++;
        rescheduleCycleJackpot(state, "slot", state.slot.attempts);
        hitLine += " Джекпот! " + challengeResultLine("slot", "jackpot", state.slot.attempts);
      }
      save();
      refreshChallenge("slot");
      return;
    }
    state.hammer.held = false;
    state.hammer.used = true;
    recordEvent("hammer");
    if ("slot" in state.digits && !isFreePlay(state)) {
      forfeitBalance();
      offerRecoveryCard("slot");
      hitLine += " " + VALERA_TEXT.FINE;
    } else if (!("slot" in state.digits)) settleResult("slot", "jackpot", 0);
    hitLine += " " + VALERA_TEXT.CLOSED;
  }
  save();
  refreshChallenge("slot");
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    $("challenge-play").querySelector(".slot-cabinet")?.animate([{ transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "translateX(0)" }], CONFIG.slot.SHAKE_MS);
  }
}

function leaveSlot(reset = false) {
  stopReelRendering();
  clearTimeMachineGreeting();
  stopArmoredIntro();
  clearValeraAds();
  hitLine = !reset && strikes >= CONFIG.slot.DAMAGE_HITS[2] ? VALERA_TEXT.RESTORED : "";
  strikes = 0;
}

export { leaveSlot, strikeSlot, renderSlot, spinSlot, cancelChallengeAnimation, resumeChallengeAnimation, stopReelRendering };
