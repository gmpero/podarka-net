import { CONFIG } from "./settings.js";
import { fullTurn, normalize, sectorAngle } from "./wheel-geometry.js";

const legacyJackpot = CONFIG.wheel.WHEEL_SECTORS.indexOf("jackpot");
const sectorCount = CONFIG.wheel.WHEEL_SECTORS.length;
export const LEVEL_WHEEL_MIN = 45;
export const LEVEL_WHEEL_START = legacyJackpot * sectorAngle - sectorAngle / 2;

export function clampWheelWidth(width) {
  return Math.max(LEVEL_WHEEL_MIN, Math.min(fullTurn, width));
}

export function roundWheelWidth(width) {
  if (width <= LEVEL_WHEEL_MIN) return LEVEL_WHEEL_MIN;
  return clampWheelWidth(Math.round(width * 100 / fullTurn) * fullTurn / 100);
}

export function signedWheelDelta(previous, current) {
  return normalize(current - previous + fullTurn / 2) - fullTurn / 2;
}

export function wheelPointer(bounds, x, y) {
  const dx = x - bounds.left - bounds.width / 2;
  const dy = y - bounds.top - bounds.height / 2;
  return {
    angle: normalize(Math.atan2(dx, -dy) * 180 / Math.PI),
    radius: Math.hypot(dx, dy) / (Math.min(bounds.width, bounds.height) / 2),
  };
}

export function levelWheelSectors(width) {
  const rest = (fullTurn - width) / (sectorCount - 1);
  return Array.from({ length: sectorCount }, (_, index) => {
    const start = index === 0 ? 0 : width + (index - 1) * rest;
    return { start, center: LEVEL_WHEEL_START + start + (index === 0 ? width : rest) / 2,
      end: index === 0 ? width : index === sectorCount - 1 ? fullTurn : start + rest };
  });
}

export function levelWheelLanding(width, compass, random = Math.random) {
  const chance = compass ? width / fullTurn : 0;
  const won = random() < chance;
  const fraction = Math.max(.002, Math.min(.998, random()));
  const span = won ? width : fullTurn - width;
  const start = LEVEL_WHEEL_START + (won ? 0 : width);
  return { won, position: normalize(-start - span * fraction) };
}
