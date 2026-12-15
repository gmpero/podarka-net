import { CONFIG } from "../game.config.js";
import { playEffect, stopEffect } from "./audio.js";
import { recordValeraAdClose } from "./chat-events.js";
import { AD_MESSAGES } from "./content/valera-ads.js";
import { $, button } from "./dom.js";

const positions = [[50, 25], [0, 40], [100, 54], [12, 73], [87, 84], [30, 12], [72, 65], [52, 94]];
let nextMessage = 0;
let nextPosition = 0;
let lastSound = -Infinity;

function playAdSound() {
  const now = performance.now();
  if (now - lastSound < CONFIG.valeraAds.SOUND_INTERVAL_MS) return;
  lastSound = now;
  playEffect("valera-ad");
}

function addWindow(layer) {
  const [title, body] = AD_MESSAGES[nextMessage];
  nextMessage = (nextMessage + 1) % AD_MESSAGES.length;
  const [x, y] = positions[nextPosition];
  nextPosition = (nextPosition + 1) % positions.length;
  const ad = document.createElement("article");
  ad.className = "retro-window valera-ad";
  ad.style.setProperty("--ad-x", x + "%");
  ad.style.setProperty("--ad-y", y + "%");
  const bar = document.createElement("header");
  bar.className = "retro-titlebar";
  const caption = document.createElement("strong");
  caption.textContent = title;
  const dismiss = () => {
    if (ad.parentNode !== layer) return;
    const focused = document.activeElement === close || document.activeElement === okay;
    ad.remove();
    recordValeraAdClose();
    const available = CONFIG.valeraAds.MAX_WINDOWS - layer.childElementCount;
    for (let count = 0; count < Math.min(available, CONFIG.valeraAds.WINDOWS_PER_CLOSE); count++) addWindow(layer);
    if (focused) layer.lastElementChild.querySelector("button").focus({ preventScroll: true });
    playAdSound();
  };
  const close = button("×", "retro-close", dismiss);
  close.setAttribute("aria-label", "Закрыть рекламу «" + title + "»");
  const okay = button("ОК", "retro-confirm", dismiss);
  const content = document.createElement("div");
  content.className = "retro-message";
  const icon = document.createElement("span");
  icon.className = "retro-info";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = "i";
  const message = document.createElement("p");
  message.textContent = body;
  bar.append(caption, close);
  content.append(icon, message, okay);
  ad.append(bar, content);
  layer.append(ad);
}

export function showValeraAds() {
  const layer = $("valera-ads");
  if (!layer.hidden) return;
  layer.hidden = false;
  addWindow(layer);
  playAdSound();
}

export function clearValeraAds() {
  const layer = $("valera-ads");
  if (layer.hidden) return;
  layer.hidden = true;
  layer.replaceChildren();
  stopEffect("valera-ad");
  lastSound = -Infinity;
}
