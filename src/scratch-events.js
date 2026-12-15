import { CONFIG } from "../game.config.js";
import { randomInt } from "./random.js";
import { isPrizeAttempt } from "./rules.js";

export function startScratchEvents(progress) {
  progress.scratch.special ??= {
    completed: 0,
    checkAt: CONFIG.scratch.CHECK_ATTEMPTS.map(attempts => randomInt(attempts)),
    licenseAt: randomInt(CONFIG.scratch.LICENSE_ATTEMPTS),
    checksPassed: 0,
    pendingCheck: null,
    licensed: false
  };
}

export function plannedScratchEvent(progress, attempt) {
  const special = progress.scratch.special;
  const eligible = { jackpot: isPrizeAttempt(progress, "scratch", attempt) };
  if (special) {
    const nextCard = special.completed + 1;
    eligible.check = !special.pendingCheck && nextCard >= (special.checkAt[special.checksPassed] ?? Infinity);
    eligible.license = !special.licensed && !special.pendingCheck &&
      special.checksPassed === special.checkAt.length && nextCard >= special.licenseAt;
  }
  return CONFIG.scratch.EVENT_PRIORITY.find(event => eligible[event]);
}
