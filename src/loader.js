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
  "bg-main.png", "captcha-snow.png", "avatar-bot.png", "avatar-archive.png", "avatar-guest.png", "gmpero-hedgehog.png",
  "item-hammer.png", "slot-cracks-light.png", "slot-cracks-heavy.png",
  "wheel-base.png", "wheel-arrow.png", "slot-cabinet.png", "slot-cabinet-destroyed.png",
  "icon-bonus.png", "icon-jackpot.png", "icon-lose.png", "icon-win.png",
  "gift-box-body.png", "gift-box-lid.png", "box-broken-bauble.png", "box-mandarin.png", "box-receipt.png",
  "slot-banana.png", "slot-bomb.png", "slot-carrot.png", "slot-green-bauble.png", "slot-red-bauble.png",
  "scratch-bell.png", "scratch-candy.png", "achievement-question.png", "achievement-card.png"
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
      image.src = `assets/${name}`;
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
