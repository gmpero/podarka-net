import { CONFIG } from "./settings.js";
import { $ } from "./dom.js";
import { state, save } from "./state.js";
import { personalization } from "./personalization.js";
import { creditsTrack, playCreditsAudio, prepareCreditsAudio, restoreCreditsAudio, syncMusicZone } from "./audio.js";
import { renderScreen } from "./navigation-hooks.js";

const referenceDuration = 104.045714;
const cueTimes = [0, 7.8, 15.5, 23, 31, 35, 50, 65, 82];
let panel, scroll, previousFocus, frame, lastFrame, lastSaved, expectedScroll;
let anchors, captions, portalCredit;
let running = false;
let silent = false;
let autoplayBlocked = false;
let manuallyScrolled = false;
let time = 0;
let generation = 0;
let sourceUrl;
let imagesPrepared = false;
const number = new Intl.NumberFormat("ru");

function formatPlayTime(milliseconds) {
  const seconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) return `${number.format(Math.floor(minutes / 60))} ч ${minutes % 60} мин`;
  return minutes ? `${minutes} мин ${seconds % 60} сек` : `${seconds} сек`;
}

function renderStats() {
  const { activeMs, spent, wins, losses, jackpots, partial } = state.global.playStatistics;
  const observed = (value, format = number.format) => partial && !value ? "—" : format(value);
  const groups = [
    ["Ваши показатели", [
      ["Игрок", personalization.name ?? "Вы"],
      ["Время в игре", observed(activeMs, formatPlayTime)],
      ["Победы", observed(wins)],
      ["Поражения", observed(losses)],
      ["Джекпоты", observed(jackpots)],
      ["Потрачено монет", observed(spent)],
    ]],
  ];
  $("credits-statistics-note").hidden = !partial;
  $("credits-statistics").replaceChildren(...groups.map(([label, stats]) => {
    const group = document.createElement("section");
    const heading = document.createElement("h3");
    heading.textContent = label;
    const tiles = document.createElement("dl");
    for (const [name, value] of stats) {
      const tile = document.createElement("div");
      const term = document.createElement("dt");
      const detail = document.createElement("dd");
      term.textContent = name;
      detail.textContent = typeof value === "number" ? number.format(value) : value;
      tile.append(term, detail);
      tiles.append(tile);
    }
    group.append(heading, tiles);
    return group;
  }));
}

function duration() {
  return Number.isFinite(creditsTrack.duration) && creditsTrack.duration > 0
    ? creditsTrack.duration : referenceDuration;
}

function rebuildTimeline() {
  const scale = duration() / referenceDuration;
  const results = $("credits-results").offsetTop;
  const panels = [...scroll.children].slice(0, -1);
  anchors = panels.map((section, index) => [cueTimes[index] * scale, section.offsetTop]);
  const portal = anchors[5];
  anchors.splice(6, 0, [43 * scale, portal[1]]);
  const last = anchors.at(-1)[1];
  anchors.push([96 * scale, last + (results - last) * .75], [duration(), results]);
}

function interpolate(value, from, to) {
  if (value <= anchors[0][from]) return anchors[0][to];
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1], b = anchors[i];
    if (value <= b[from]) {
      const fraction = (value - a[from]) / Math.max(.00001, b[from] - a[from]);
      return a[to] + (b[to] - a[to]) * fraction;
    }
  }
  return anchors.at(-1)[to];
}

function move(top) {
  scroll.scrollTop = top;
  expectedScroll = scroll.scrollTop;
  manuallyScrolled = false;
}

function readManualPosition() {
  if (scroll.scrollTop === expectedScroll) return false;
  expectedScroll = scroll.scrollTop;
  time = interpolate(expectedScroll, 1, 0);
  manuallyScrolled = true;
  return true;
}

function atResults() {
  return scroll.scrollTop >= anchors.at(-1)[1] - 2;
}

function formatClock(value) {
  const seconds = Math.floor(value);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function update() {
  const session = state.global.credits;
  const position = atResults() ? duration() : time;
  $("credits-time").textContent = formatClock(position);
  $("credits-total").textContent = formatClock(Math.round(duration()));
  const progress = $("credits-progress");
  progress.max = duration();
  progress.value = position;
  progress.style.setProperty("--credits-progress", `${100 * position / duration()}%`);
  $("credits-pause").textContent = running ? "Пауза" : atResults() ? "Сначала" : time > 0 ? "Продолжить" : "Начать";
  $("credits-exit").hidden = session.mode === "first" && !atResults() && time * 1000 < CONFIG.credits.EXIT_AFTER_MS && !session.canExit;
  if (!$("credits-exit").hidden) session.canExit = true;
  const viewport = scroll.getBoundingClientRect?.();
  if (!viewport) return;
  for (const credit of captions) {
    const bounds = credit.getBoundingClientRect();
    const center = bounds.top + bounds.height / 2 - viewport.top;
    const opacity = Math.max(0, Math.min(1, (center - 20) / 65, (viewport.height - 80 - center) / 90));
    const gate = credit === portalCredit && !manuallyScrolled
      ? Math.max(0, Math.min(1, (time * referenceDuration / duration() - 43) / .8)) : 1;
    credit.style.opacity = opacity * gate;
  }
}

function remember() {
  if (panel.hidden || !state.global.credits?.mode) return;
  const results = $("credits-results").offsetTop;
  Object.assign(state.global.credits, {
    layout: 3, time,
    resultsOffset: atResults() ? Math.max(0, scroll.scrollTop - results) : null,
  });
  save();
}

function pause(keepScrollPosition = false) {
  generation++;
  if (running && !silent && !keepScrollPosition && !creditsTrack.seeking) {
    time = creditsTrack.currentTime;
    move(interpolate(time, 0, 1));
  }
  running = false;
  cancelAnimationFrame(frame);
  creditsTrack.pause();
  update();
  remember();
}

function showResults() {
  time = duration();
  move(anchors.at(-1)[1]);
  pause(true);
}

function animate(now) {
  if (!running) return;
  if (silent && lastFrame !== undefined) time += (now - lastFrame) / 1000;
  if (!silent && !creditsTrack.seeking) time = creditsTrack.currentTime;
  lastFrame = now;
  if (time >= duration() || (!silent && creditsTrack.ended)) {
    showResults();
    return;
  }
  move(interpolate(time, 0, 1));
  update();
  if (now - lastSaved >= CONFIG.credits.SAVE_INTERVAL_MS) {
    remember();
    lastSaved = now;
  }
  frame = requestAnimationFrame(animate);
}

function showAudioError() {
  $("credits-audio-status").textContent = "Не удалось запустить звук. Выберите MP3 или продолжите без музыки.";
  $("credits-audio-status").hidden = false;
  $("credits-enable-audio").hidden = true;
  $("credits-pick-audio").hidden = false;
  $("credits-silent").hidden = false;
  $("credits-audio-fallback").hidden = false;
}

function offerAudioActivation() {
  $("credits-audio-status").textContent = "Нажмите «Включить звук», чтобы слушать музыку.";
  $("credits-audio-status").hidden = false;
  $("credits-enable-audio").hidden = false;
  $("credits-pick-audio").hidden = true;
  $("credits-silent").hidden = true;
  $("credits-audio-fallback").hidden = false;
}

function start({ restart = false, autoplay = false } = {}) {
  if (running) pause();
  // A scroll gesture can have moved the viewport before its scroll event arrives.
  readManualPosition();
  const token = ++generation;
  if (restart || atResults()) time = 0;
  move(interpolate(time, 0, 1));
  $("credits-audio-status").hidden = true;
  $("credits-audio-fallback").hidden = true;
  lastFrame = undefined;
  lastSaved = performance.now();
  function begin() {
    if (token !== generation) return;
    running = true;
    update();
    frame = requestAnimationFrame(animate);
  }
  if (silent) {
    if (autoplayBlocked) offerAudioActivation();
    begin();
    return;
  }
  try {
    const playback = playCreditsAudio(time);
    if (playback === false) {
      silent = true;
      begin();
    } else {
      Promise.resolve(playback).then(begin, error => {
        if (token !== generation) return;
        if (!autoplay || error?.name !== "NotAllowedError") {
          showAudioError();
          return;
        }
        silent = true;
        autoplayBlocked = true;
        offerAudioActivation();
        begin();
      });
    }
  } catch {
    showAudioError();
  }
}

export function prepareCredits() {
  if (!imagesPrepared) {
    imagesPrepared = true;
    for (const image of $("credits-scroll").querySelectorAll("img")) {
      image.loading = "eager";
      image.decode().catch(() => { imagesPrepared = false; });
    }
  }
  return prepareCreditsAudio();
}

function display() {
  const session = state.global.credits;
  prepareCredits();
  previousFocus = document.activeElement;
  renderStats();
  panel.hidden = false;
  for (const sibling of panel.parentElement.children) if (sibling !== panel) sibling.inert = true;
  syncMusicZone("credits");
  rebuildTimeline();
  const results = anchors.at(-1)[1];
  if (session.layout === 3 && Number.isFinite(session.time)) {
    time = session.resultsOffset != null ? duration() : Math.max(0, Math.min(duration(), session.time));
    move(session.resultsOffset != null ? results + session.resultsOffset : interpolate(time, 0, 1));
  } else {
    const section = scroll.children[session.block] ?? scroll.children[0];
    move(session.mode === "replay" || session.reachedEnd ? results : section.offsetTop + section.offsetHeight * (session.fraction ?? 0));
    time = interpolate(scroll.scrollTop, 1, 0);
  }
  update();
  scroll.focus({ preventScroll: true });
  if (session.autoplay) {
    delete session.autoplay;
    save();
    start({ autoplay: true });
  }
}

export function openCredits(replay) {
  state.global.credits = {
    layout: 3, mode: replay ? "replay" : "first", time: 0,
    resultsOffset: replay ? 0 : null,
    autoplay: !replay,
  };
  save();
  if (panel) display();
}

export function resumeCredits() {
  if (state.global.credits?.mode && panel.hidden) display();
}

export function initCredits() {
  panel = $("credits");
  scroll = $("credits-scroll");
  captions = scroll.querySelectorAll(".credit");
  portalCredit = scroll.querySelector(".credit.portal");
  function resize() {
    if (panel.hidden) return;
    readManualPosition();
    const previousDuration = anchors.at(-1)[0];
    const previousEnd = anchors.at(-1)[1];
    const resultsOffset = time >= previousDuration ? Math.max(0, scroll.scrollTop - previousEnd) : null;
    rebuildTimeline();
    if (!running) time *= duration() / previousDuration;
    move(resultsOffset === null ? interpolate(time, 0, 1) : anchors.at(-1)[1] + resultsOffset);
    update();
  }
  const manual = () => { if (running) pause(); };
  scroll.addEventListener("scroll", () => {
    if (readManualPosition()) pause(true);
  }, { passive: true });
  for (const event of ["pointerdown", "wheel", "touchstart"]) scroll.addEventListener(event, manual, { passive: true });
  scroll.addEventListener("keydown", event => {
    if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(event.key)) manual();
  });
  $("credits-pause").addEventListener("click", () => running ? pause() : start());
  $("credits-restart").addEventListener("click", () => start({ restart: true }));
  $("credits-skip").addEventListener("click", showResults);
  $("credits-silent").addEventListener("click", () => { silent = true; start(); });
  $("credits-enable-audio").addEventListener("click", () => {
    pause();
    silent = false;
    autoplayBlocked = false;
    start();
  });
  $("credits-pick-audio").addEventListener("click", () => $("credits-audio-file").click());
  $("credits-audio-file").addEventListener("change", event => {
    const file = event.target.files[0];
    if (!file) return;
    pause();
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    sourceUrl = URL.createObjectURL(file);
    creditsTrack.src = sourceUrl;
    silent = false;
    autoplayBlocked = false;
    $("credits-audio-status").textContent = "MP3 выбран. Нажмите «Начать» или «Продолжить».";
    $("credits-audio-status").hidden = false;
    $("credits-audio-fallback").hidden = true;
  });
  creditsTrack.addEventListener?.("loadedmetadata", resize);
  creditsTrack.addEventListener?.("ended", () => { if (running && !silent) showResults(); });
  creditsTrack.addEventListener?.("error", () => {
    if (!panel.hidden && !silent) { pause(); showAudioError(); }
  });
  $("credits-exit").addEventListener("click", () => {
    pause();
    const first = state.global.credits.mode === "first";
    delete state.global.credits.mode;
    if (first) {
      state.events.creditsReturned = true;
      state.events.thirdAfterCredits = { cursor: 0, nextAt: Date.now() + 2000 };
    }
    save();
    panel.hidden = true;
    if (sourceUrl) {
      URL.revokeObjectURL(sourceUrl);
      sourceUrl = undefined;
      restoreCreditsAudio();
    }
    silent = false;
    autoplayBlocked = false;
    $("credits-audio-status").hidden = true;
    $("credits-audio-fallback").hidden = true;
    for (const sibling of panel.parentElement.children) if (sibling !== panel) sibling.inert = false;
    renderScreen();
    (first ? $("chat-log") : previousFocus)?.focus({ preventScroll: true });
  });
  $("credits-replay").addEventListener("click", () => {
    $("achievement-dialog").close();
    openCredits(true);
    previousFocus = $("achievement-paper");
  });
  const pauseIfOpen = () => { if (!panel.hidden) pause(); };
  globalThis.addEventListener?.("pagehide", pauseIfOpen);
  globalThis.addEventListener?.("resize", resize);
  document.addEventListener("visibilitychange", () => { if (document.hidden) pauseIfOpen(); });
}
