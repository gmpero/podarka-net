// Короткие эффекты экрана не влияют на сохранённые результаты.
let animationUntil = 0;
let scratching = false;

export function markAnimation(duration) {
  animationUntil = Math.max(animationUntil, Date.now() + duration);
}

export function setScratching(active) {
  scratching = active;
}

export function clearGameActivity() {
  animationUntil = 0;
  scratching = false;
}

export function gameEffectRunning(tab) {
  return Date.now() < animationUntil || (tab === "scratch" && scratching);
}
