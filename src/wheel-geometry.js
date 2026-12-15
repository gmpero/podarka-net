import { CONFIG } from "./settings.js";

const fullTurn = 360;
const sectorAngle = fullTurn / CONFIG.wheel.WHEEL_SECTORS.length;
const normalize = (degrees) => ((degrees % fullTurn) + fullTurn) % fullTurn;
const positionFor = (sector) => normalize(-sector * sectorAngle);
const startPosition = positionFor(CONFIG.wheel.WHEEL_SECTORS.indexOf("jackpot"));

export { fullTurn, sectorAngle, normalize, positionFor, startPosition };
