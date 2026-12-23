import { createTimeline, playbackTime } from "./credits-motion.js";
import { CONFIG } from "./settings.js";
import { $ } from "./dom.js";
import { totals } from "./levels.js";
import { state, save } from "./state.js";
import { personalization } from "./personalization.js";
import { creditsTrack, playCreditsAudio, prepareCreditsAudio, restoreCreditsAudio, syncMusicZone } from "./audio.js";
import { renderScreen } from "./navigation-hooks.js";

const { REFERENCE_SECONDS: referenceDuration, CUES: cueTimes, PORTAL_END_SECONDS, OUTRO_SECONDS } = CONFIG.credits;
let panel, scroll, menu, previousFocus, frame, lastFrame, lastSaved, expectedScroll;
let film, anchors, timeline, portalCredit, viewportHeight, visibleTop;
let captions = [];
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
  const { activeMs, spent, wins, losses, jackpots, hits, partial } = state.global.playStatistics;
  const observed = (value, format = number.format) => partial && !value ? "—" : format(value);
  const groups = [
    ["Ваши показатели", [
      ["Игрок", personalization.name ?? "Вы"],
      ["Время в игре", observed(activeMs, formatPlayTime)],
      ["Победы", observed(wins)],
      ["Поражения", observed(losses)],
      ["Джекпоты", observed(jackpots)],
      ["Потрачено монет", observed(spent)],
      ["Удары по Валере", observed(hits ?? 0)],
      ["Из них по броне", observed(totals(state).armoredHits)],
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
  const panels = [...film.children].slice(0, -1);
  anchors = panels.map((section, index) => [cueTimes[index] * scale, section.offsetTop]);
  const portal = anchors[5];
  anchors.splice(6, 0, [PORTAL_END_SECONDS * scale, portal[1]]);
  const last = anchors.at(-1)[1];
  anchors.push([OUTRO_SECONDS * scale, last + (results - last) * .75], [duration(), results]);
  timeline = createTimeline(anchors);
  const origin = film.getBoundingClientRect().top;
  viewportHeight = scroll.clientHeight;
  captions = Array.from(film.querySelectorAll(".credit"), element => {
    const rect = element.getBoundingClientRect();
    return { element, centerY: rect.top + rect.height / 2 - origin };
  });
}

// В движении меняется только смещение ленты. На паузе возвращаем
// нативную прокрутку для жестов, клавиатуры и просмотра статистики.
function move(top) {
  manuallyScrolled = false;
  if (running) {
    if (top !== visibleTop) film.style.transform = "translate3d(0," + (expectedScroll - top) + "px,0)";
    visibleTop = top;
  } else {
    film.style.transform = "";
    scroll.scrollTop = top;
    visibleTop = expectedScroll = scroll.scrollTop;
  }
}

function readManualPosition() {
  const top = scroll.scrollTop;
  if (top === expectedScroll) return false;
  visibleTop = expectedScroll = top;
  time = timeline.timeAt(top);
  manuallyScrolled = true;
  return true;
}

function atResults() {
  return visibleTop >= anchors.at(-1)[1] - 2;
}

function formatClock(value) {
  const seconds = Math.floor(value);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function setLabel(id, text) {
  const element = $(id);
  if (element.textContent !== text) element.textContent = text;
}

function update() {
  const session = state.global.credits;
  const position = atResults() ? duration() : time;
  setLabel("credits-time", formatClock(position));
  setLabel("credits-total", formatClock(Math.round(duration())));
  const progress = $("credits-progress");
  if (progress.max !== duration()) progress.max = duration();
  progress.value = position;
  progress.style.setProperty("--credits-progress", `${100 * position / duration()}%`);
  setLabel("credits-pause", running ? "Пауза" : atResults() ? "Сначала" : time > 0 ? "Продолжить" : "Начать");
  const exit = $("credits-exit");
  const hidden = session.mode === "first" && !atResults() && time * 1000 < CONFIG.credits.EXIT_AFTER_MS && !session.canExit;
  if (exit.hidden !== hidden) exit.hidden = hidden;
  if (!hidden) session.canExit = true;
  for (const caption of captions) {
    const center = caption.centerY - visibleTop;
    const opacity = Math.max(0, Math.min(1, (center - 20) / 65, (viewportHeight - 80 - center) / 90));
    const gate = caption.element === portalCredit && !manuallyScrolled
      ? Math.max(0, Math.min(1, (time * referenceDuration / duration() - PORTAL_END_SECONDS) / .8)) : 1;
    const value = opacity * gate;
    if (caption.opacity !== value) {
      caption.element.style.opacity = value;
      caption.opacity = value;
    }
  }
}

function remember() {
  if (panel.hidden || !state.global.credits?.mode) return;
  const results = anchors.at(-1)[1];
  Object.assign(state.global.credits, {
    layout: 3, time,
    resultsOffset: atResults() ? Math.max(0, visibleTop - results) : null,
  });
  save();
}

function pause(keepScrollPosition = false) {
  generation++;
  if (!running) {
    readManualPosition();
    keepScrollPosition = true;
  }
  if (running && !silent && !keepScrollPosition && !creditsTrack.seeking) {
    time = creditsTrack.currentTime;
  }
  running = false;
  film.style.willChange = "";
  if (keepScrollPosition) film.style.transform = "";
  else move(timeline.position(time));
  cancelAnimationFrame(frame);
  creditsTrack.pause();
  menu.hidden = false;
  update();
  remember();
}

function showResults() {
  time = duration();
  running = false;
  move(anchors.at(-1)[1]);
  pause(true);
}

function animate(now) {
  if (!running) return;
  const elapsed = lastFrame === undefined ? 0 : Math.max(0, (now - lastFrame) / 1000);
  lastFrame = now;
  if (silent || !creditsTrack.seeking) {
    const audioTime = silent ? null : creditsTrack.currentTime;
    time = playbackTime(time, elapsed, audioTime);
    if (!silent && audioTime >= anchors[5][0] && audioTime <= anchors[6][0]) time = audioTime;
  }
  if (time >= duration() || (!silent && creditsTrack.ended)) {
    showResults();
    return;
  }
  move(timeline.position(time));
  update();
  if (now - lastSaved >= CONFIG.credits.SAVE_INTERVAL_MS) {
    remember();
    lastSaved = now;
  }
  frame = requestAnimationFrame(animate);
}

function showAudioError() {
  menu.hidden = false;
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
  restart ||= atResults();
  readManualPosition();
  const token = ++generation;
  menu.hidden = true;
  scroll.focus({ preventScroll: true });
  if (restart || atResults()) time = 0;
  move(timeline.position(time));
  $("credits-audio-status").hidden = true;
  $("credits-audio-fallback").hidden = true;
  lastFrame = undefined;
  lastSaved = performance.now();
  function begin() {
    if (token !== generation) return;
    running = true;
    film.style.willChange = "transform";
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
  menu.hidden = Boolean(session.autoplay);
  panel.hidden = false;
  for (const sibling of panel.parentElement.children) if (sibling !== panel) sibling.inert = true;
  syncMusicZone("credits");
  rebuildTimeline();
  const results = anchors.at(-1)[1];
  if (session.layout === 3 && Number.isFinite(session.time)) {
    time = session.resultsOffset != null ? duration() : Math.max(0, Math.min(duration(), session.time));
    move(session.resultsOffset != null ? results + session.resultsOffset : timeline.position(time));
  } else {
    const section = film.children[session.block] ?? film.children[0];
    move(session.mode === "replay" || session.reachedEnd ? results : section.offsetTop + section.offsetHeight * (session.fraction ?? 0));
    time = timeline.timeAt(visibleTop);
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

// Во время инерционной прокрутки браузер может поглотить click,
// даже если палец опустился на кнопку и поднялся над ней.
function bindPlaybackButton(id, action) {
  const button = $(id);
  // Инерция может сменить «Сначала» на «Продолжить» до отпускания кнопки.
  let restartOnPress = false;
  button.addEventListener("pointerdown", () => { restartOnPress = atResults(); });
  button.addEventListener("pointercancel", () => { restartOnPress = false; });
  button.addEventListener("click", event => {
    if (!menu.hidden) action(event?.detail ? restartOnPress : false);
    restartOnPress = false;
  });
  button.addEventListener("touchend", event => {
    if (menu.hidden || event.touches.length || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    if (document.elementFromPoint(touch.clientX, touch.clientY) !== button) return;
    event.preventDefault();
    action(restartOnPress);
    restartOnPress = false;
  }, { passive: false });
}

export function initCredits() {
  panel = $("credits");
  menu = $("credits-menu");
  scroll = $("credits-scroll");
  film = $("credits-film");
  portalCredit = scroll.querySelector(".credit.portal");
  function resize() {
    if (panel.hidden) return;
    if (!running) readManualPosition();
    else expectedScroll = scroll.scrollTop;
    const previousDuration = anchors.at(-1)[0];
    const previousEnd = anchors.at(-1)[1];
    const resultsOffset = time >= previousDuration ? Math.max(0, scroll.scrollTop - previousEnd) : null;
    rebuildTimeline();
    if (!running) time *= duration() / previousDuration;
    move(resultsOffset === null ? timeline.position(time) : anchors.at(-1)[1] + resultsOffset);
    update();
  }
  const manual = () => { if (menu.hidden) pause(); };
  scroll.addEventListener("scroll", () => {
    if (panel.hidden) return;
    // Последний кадр инерции не должен отменять только что запущенный показ.
    if (menu.hidden) {
      if (scroll.scrollTop !== expectedScroll) scroll.scrollTop = expectedScroll;
      return;
    }
    if (readManualPosition()) pause(true);
  }, { passive: true });
  for (const event of ["pointerdown", "wheel", "touchstart"]) scroll.addEventListener(event, manual, { passive: true });
  scroll.addEventListener("keydown", event => {
    if (event.key === " ") {
      event.preventDefault();
      if (!event.repeat) menu.hidden ? pause() : start();
    } else if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End"].includes(event.key)) manual();
  });
  bindPlaybackButton("credits-pause", restart => start({ restart }));
  bindPlaybackButton("credits-restart", () => start({ restart: true }));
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
      state.events.thirdAfterCredits = { cursor: 0, nextAt: Date.now() + CONFIG.credits.RETURN_DELAY_MS };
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
