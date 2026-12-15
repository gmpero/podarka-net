import { CONFIG } from "./settings.js";
import { LOADER_PHRASES, LOADER_SLOW } from "./content.js";

// CSS сохраняет исходные значения до загрузки модуля.
for (const [name, duration] of Object.entries({ ...CONFIG.visuals, VICTORY_MS: CONFIG.progression.VICTORY_MS })) {
  if (typeof duration !== "number") continue;
  document.documentElement.style.setProperty(`--${name.toLowerCase().replaceAll("_", "-")}`, `${duration}ms`);
}

const loader = document.getElementById("startup-loader");
const line = document.getElementById("startup-line");

let index = 0;
const timer = setInterval(() => {
  if (loader.dataset.failed) return;
  index = (index + 1) % LOADER_PHRASES.length;
  line.textContent = LOADER_PHRASES[index];
}, CONFIG.loader.PHRASE_MS);
const stylesheet = document.getElementById("game-style");
const styleReady = new Promise(resolve => {
  if (stylesheet.media === "all" || stylesheet.dataset.failed) resolve();
  else {
    stylesheet.addEventListener("load", resolve, { once: true });
    stylesheet.addEventListener("error", resolve, { once: true });
  }
});
const imageFiles = [
  "backgrounds/bg-main.png", "backgrounds/captcha-snow.png", "chat/avatar-bot.png", "chat/avatar-archive.png", "chat/avatar-guest.png", "ui/gmpero-hedgehog.png",
  "games/item-hammer.png", "games/slot-cracks-light.png", "games/slot-cracks-heavy.png",
  "games/wheel-base.png", "games/wheel-arrow.png", "games/slot-cabinet.png", "games/slot-cabinet-destroyed.png",
  "games/icon-bonus.png", "games/icon-jackpot.png", "games/icon-lose.png", "games/icon-win.png",
  "games/gift-box-body.png", "games/gift-box-lid.png", "games/box-broken-bauble.png", "games/box-mandarin.png", "games/box-receipt.png",
  "games/slot-banana.png", "games/slot-bomb.png", "games/slot-carrot.png", "games/slot-green-bauble.png", "games/slot-red-bauble.png",
  "games/scratch-bell.png", "games/scratch-candy.png", "ui/achievement-question.png", "ui/achievement-card.png"
];
async function connectImageCache() {
  if (!("serviceWorker" in navigator) || !/^https?:$/.test(location.protocol)) return;
  const workers = navigator.serviceWorker;
  await new Promise(resolve => {
    function done() {
      clearTimeout(deadline);
      workers.removeEventListener("controllerchange", done);
      resolve();
    }
    const deadline = setTimeout(done, CONFIG.loader.WORKER_WAIT_MS);
    workers.addEventListener("controllerchange", done);
    workers.register("./image-cache.js", { type: "module" }).then(() => {
      if (workers.controller) done();
    }).catch(done);
  });
}
const preloadedImages = [];
const imagesReady = connectImageCache().then(async () => {
  let next = 0;
  async function preload() {
    while (next < imageFiles.length) {
      const name = imageFiles[next++];
      const image = new Image();
      preloadedImages.push(image);
      image.src = `assets/images/${name}`;
      await Promise.resolve().then(() => image.decode()).catch(() => {
        console.warn("Не удалось подготовить изображение", name);
      });
    }
  }
  await Promise.all(Array.from({ length: CONFIG.loader.PARALLEL_IMAGES }, preload));
});
const gameReady = new Promise(resolve => {
  document.addEventListener("game-ready", resolve, { once: true });
});
const preview = new URLSearchParams(location.search).get("loader") === "preview";
const introKey = CONFIG.loader.SEEN_KEY;
let firstVisit = true;
try {
  firstVisit = localStorage.getItem(introKey) !== "1";
} catch {
  // Storage can be unavailable in private or restricted contexts.
}
const displayTime = new Promise(resolve => {
  setTimeout(resolve, preview ? CONFIG.loader.PREVIEW_MS : firstVisit ? CONFIG.loader.FIRST_VISIT_MS : 0);
});
const slowTimer = setTimeout(() => {
  clearInterval(timer);
  if (loader.dataset.failed) return;
  line.textContent = LOADER_SLOW;
  line.removeAttribute("aria-hidden");
}, CONFIG.loader.SLOW_MS);
// Изображения могут продолжить загрузку после окончания заставки.
const preloadDeadline = new Promise(resolve => {
  const deadline = setTimeout(resolve, CONFIG.loader.SLOW_MS);
  imagesReady.catch(error => console.warn("Ошибка предзагрузки изображений", error)).finally(() => {
    clearTimeout(deadline);
    resolve();
  });
});
Promise.all([styleReady, preloadDeadline, gameReady, displayTime]).then(() => {
  if (!preview && firstVisit) {
    try {
      localStorage.setItem(introKey, "1");
    } catch {
      // A blocked storage provider does not prevent the game from starting.
    }
  }
  clearInterval(timer);
  clearTimeout(slowTimer);
  document.documentElement.classList.remove("booting");
  loader.hidden = true;
  document.dispatchEvent(new Event("game-visible"));
});
