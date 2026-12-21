import { LEVEL_WHEEL } from "../content/level-wheel.js";
import { CONFIG } from "../settings.js";
import { $ } from "../dom.js";
import { symbolIcon } from "../game-ui.js";
import { hasItem } from "../items.js";
import { clampWheelWidth, LEVEL_WHEEL_MIN, LEVEL_WHEEL_START, levelWheelSectors, roundWheelWidth, signedWheelDelta, wheelPointer } from "../level-wheel-geometry.js";
import { activeRoundGame } from "../rules.js";
import { state, save } from "../state.js";
import { fullTurn } from "../wheel-geometry.js";
import { isVip, usesLevelTwo } from "../game-variants.js";
import { recordEvent, renderAchievementUI } from "../achievements.js";

let owner;
let width = LEVEL_WHEEL_MIN;
let gesture;
let reaction = "";

export function isCompassWheel() {
  return usesLevelTwo(state, "wheel");
}

function minimumWidth() {
  return isVip(state) ? fullTurn * CONFIG.vip.WHEEL_WIN_CHANCE : LEVEL_WHEEL_MIN;
}

function syncVisit() {
  if (owner === state) return;
  leaveCompassWheel();
  owner = state;
  const saved = state.pendingSpin?.sectorWidth ?? (isVip(state) ? state.vipSectorWidth : undefined);
  width = Number.isFinite(saved) ? clampWheelWidth(saved, minimumWidth()) : minimumWidth();
}

export function leaveCompassWheel() {
  if (gesture) {
    const pointer = gesture.id;
    gesture = undefined;
    const handle = $("wheel-sector-handle");
    if (handle.hasPointerCapture?.(pointer)) handle.releasePointerCapture(pointer);
  }
  width = LEVEL_WHEEL_MIN;
  reaction = "";
  owner = undefined;
}

export function compassWheelWidth() {
  syncVisit();
  return width;
}

export function compassDragging() {
  return Boolean(gesture);
}

export function compassReaction() {
  return reaction;
}

export function clearCompassReaction() {
  reaction = "";
}

function markReaction(id) {
  if (state.events[id]) return;
  state.events[id] = true;
  reaction = LEVEL_WHEEL.reactions[id];
}

function changeWidth(next) {
  const previous = width;
  width = clampWheelWidth(next, minimumWidth());
  if (width === previous) return;
  if (isVip(state)) state.vipSectorWidth = width;
  if (width > previous) markReaction("compassExpanded");
  if (width >= 180) markReaction("compassHalf");
  if (width === fullTurn && previous !== fullTurn) {
    markReaction("compassFull");
    recordEvent("compassFull");
  }
}

function polarPosition(angle, radius) {
  const radians = angle * Math.PI / 180;
  return { left: `${50 + radius * Math.sin(radians)}%`, top: `${50 - radius * Math.cos(radians)}%` };
}

export function renderCompassWheel() {
  syncVisit();
  const disk = $("disk");
  const face = $("level-wheel-face");
  const handle = $("wheel-sector-handle");
  const reset = $("vip-compass-reset");
  const level2 = isCompassWheel();
  disk.dataset.compassWheel = String(level2);
  face.hidden = !level2;
  handle.hidden = !level2 || !hasItem(state, "compass") || Boolean(state.pendingSpin);
  reset.hidden = !hasItem(state, "compass");
  reset.title = level2 ? LEVEL_WHEEL.resetLabel : LEVEL_WHEEL.fixedLabel;
  reset.setAttribute("aria-label", reset.title);
  reset.disabled = Boolean(gesture || activeRoundGame(state));
  if (!level2) return;
  const visibleWidth = state.pendingSpin?.sectorWidth ?? width;
  const sectors = levelWheelSectors(visibleWidth, isVip(state) ? 2 : undefined);
  if (face.children.length !== sectors.length) {
    face.replaceChildren();
    face.append(...sectors.map((sector, index) => {
      const icon = symbolIcon(index === 0 ? "jackpot" : "lose");
      icon.alt = "";
      icon.className = "wheel-icon";
      return icon;
    }));
  }
  const visible = sectors.filter(sector => sector.end > sector.start).map((sector, index) => ({
    ...sector, color: index === 0 ? "#268c21" : index % 2 ? "#b81224" : "#861227",
  }));
  const feather = Math.min(.24, ...visible.map(({ start, end }) => (end - start) / 3));
  const stops = [`${visible.at(-1).color} 0deg`,
    ...visible.map(({ start, end, color }) => `${color} ${start + 2 * feather}deg ${end}deg`)];
  face.style.setProperty("--sector-colors", visible.length === 1 ? visible[0].color
    : `conic-gradient(from ${LEVEL_WHEEL_START - feather}deg, ${stops.join(", ")})`);
  sectors.forEach(({ start, end, center }, index) => {
    const icon = face.children[index];
    const angle = end - start;
    icon.hidden = angle < 1;
    Object.assign(icon.style, polarPosition(center, 37), {
      width: `${Math.min(index === 0 ? 24 : 18, angle * .58)}%`,
      transform: `rotate(${-state.position}deg)`,
    });
  });
  Object.assign(handle.style, polarPosition(LEVEL_WHEEL_START + visibleWidth + state.position, 43));
}

export function initCompassWheel(render) {
  const handle = $("wheel-sector-handle");
  const stage = $("wheel-stage");
  const canAdjust = () => isCompassWheel() && state.activeTab === "wheel" && hasItem(state, "compass") && !activeRoundGame(state);
  $("vip-compass-reset").addEventListener("click", () => {
    if (gesture || state.activeTab !== "wheel" || !hasItem(state, "compass") || activeRoundGame(state)) return;
    syncVisit();
    if (!isCompassWheel()) {
      reaction = reaction === LEVEL_WHEEL.fixed ? "" : LEVEL_WHEEL.fixed;
      render();
      return;
    }
    const minimum = minimumWidth();
    if (isVip(state) && width !== minimum) {
      const previous = state.vipSectorWidth;
      state.vipSectorWidth = minimum;
      if (!save()) {
        state.vipSectorWidth = previous;
        return;
      }
    }
    width = minimum;
    clearCompassReaction();
    render();
  });
  const pointer = event => {
    const bounds = stage.getBoundingClientRect();
    return {
      ...wheelPointer(bounds, event.clientX, event.clientY),
      layout: [bounds.left, bounds.top, bounds.width, bounds.height].join(","),
    };
  };
  handle.addEventListener("pointerdown", event => {
    if (event.button !== 0 || gesture || !canAdjust()) return;
    syncVisit();
    const { angle, radius, layout } = pointer(event);
    if (radius < .35 || radius > 1.25) return;
    event.preventDefault();
    gesture = { id: event.pointerId, angle, layout };
    handle.setPointerCapture(event.pointerId);
    markReaction("compassUsed");
    render();
  });
  handle.addEventListener("pointermove", event => {
    if (gesture?.id !== event.pointerId) return;
    const { angle, radius, layout } = pointer(event);
    if (radius < .35 || radius > 1.45) {
      gesture.angle = undefined;
      return;
    }
    if (gesture.angle !== undefined && gesture.layout === layout) changeWidth(width + signedWheelDelta(gesture.angle, angle));
    gesture.angle = angle;
    gesture.layout = layout;
    render();
  });
  const finish = event => {
    if (gesture?.id !== event.pointerId) return;
    gesture = undefined;
    if (!isVip(state)) changeWidth(roundWheelWidth(width));
    if (handle.hasPointerCapture?.(event.pointerId)) handle.releasePointerCapture(event.pointerId);
    save();
    render();
    renderAchievementUI(false);
  };
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) handle.addEventListener(event, finish);
  handle.addEventListener("keydown", event => {
    const direction = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (!direction || gesture || !canAdjust()) return;
    event.preventDefault();
    syncVisit();
    markReaction("compassUsed");
    changeWidth(roundWheelWidth(width + direction * 3.6, minimumWidth()));
    save();
    render();
    renderAchievementUI(false);
  });
}
