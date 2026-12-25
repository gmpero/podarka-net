import { ARMORED_HIT_LINES, ARMORED_INTRO } from "../content/armored-valera.js";
import { $ } from "../dom.js";
import { findItem, unlockItem } from "../items.js";
import { state, save } from "../state.js";
import { renderScreen } from "../navigation-hooks.js";
import { markAnimation } from "../game-activity.js";
import { playEffect, stopEffect } from "../audio.js";
import { CONFIG } from "../settings.js";
import { isFreePlay, isVip } from "../game-variants.js";
import { recordEvent } from "../achievements.js";

const HIT_DELAY = 220;
let introTimer;
let latestImpact;

function createIntro() {
  if (isFreePlay(state) || isVip(state)) return { hits: 0, lines: ["Автомат готов."], cursor: 0, nextAt: null };
  const first = state.global.snapshots[1];
  if (first?.hammer?.earned || state.hammer.earned) {
    state.hammer = { earned: true, held: true, used: false };
  }
  const lines = [...(first?.hammer?.used ? ARMORED_INTRO.destroyed : ARMORED_INTRO.familiar)];
  if (first?.slot?.adDefense?.installed) lines.push(ARMORED_INTRO.adblock);
  if (!state.hammer.held) lines.push(...ARMORED_INTRO.giveHammer);
  return { hits: 0, lines, cursor: 0, nextAt: Date.now() + CONFIG.slot.ARMORED_INTRO_MS };
}

export function stopArmoredIntro() {
  clearTimeout(introTimer);
}

export function armoredIntroPending() {
  return state.slot.armored?.nextAt != null;
}

export function updateArmoredIntro() {
  stopArmoredIntro();
  if (!$("startup-loader").hidden) return;
  if (!state.slot.armored) {
    state.slot.armored = createIntro();
    save();
  }
  const armor = state.slot.armored;
  if (armor.nextAt === null) return;
  const now = Date.now();
  if (armor.nextAt <= now) {
    if (armor.cursor + 1 < armor.lines.length) {
      armor.cursor++;
      armor.nextAt = now + CONFIG.slot.ARMORED_INTRO_MS;
    } else {
      armor.nextAt = null;
      if (!state.hammer.held) {
        unlockItem(state, "hammer");
        findItem(state, "hammer");
      }
    }
    save();
  }
  if (armor.nextAt !== null) {
    introTimer = setTimeout(() => {
      if (state.slot.armored === armor && state.activeTab === "slot") renderScreen();
    }, armor.nextAt - now);
  }
}

export function armoredPresentation() {
  const armor = state.slot.armored;
  if (!armor) return {};
  const impact = latestImpact?.armor === armor && Date.now() - latestImpact.at < HIT_DELAY ? latestImpact : undefined;
  return {
    impact,
    hammerWiggle: armoredIntroPending() && armor.lines[armor.cursor] === ARMORED_INTRO.destroyed[2],
    line: armoredIntroPending() || (!state.slot.round && armor.hits === 0) ? armor.lines[armor.cursor] : armor.lastHitLine,
  };
}

export function strikeArmoredValera() {
  const armor = state.slot.armored;
  const now = Date.now();
  if (!armor || armoredIntroPending() || state.items.pending ||
      (latestImpact?.armor === armor && now - latestImpact.at < HIT_DELAY)) return false;
  latestImpact = { armor, at: now };
  armor.hits++;
  state.global.playStatistics.hits++;
  armor.lastHitLine = ARMORED_HIT_LINES[armor.hits] ?? null;
  if (armor.hits === CONFIG.slot.MACHINE_UNLOCK_HITS) unlockItem(state, "timeMachine");
  recordEvent("armoredStrike");
  save();
  stopEffect("armored-hit");
  playEffect("armored-hit");
  markAnimation(HIT_DELAY);
  renderScreen();
  return true;
}
