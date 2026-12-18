import { CONFIG } from "./settings.js";
import { $ } from "./dom.js";
import { state, save } from "./state.js";
import { personalization } from "./personalization.js";
import { syncMusicZone } from "./audio.js";
import { renderScreen } from "./navigation-hooks.js";

let frame;
let lastFrame;
let lastSaved;
let manualUntil = 0;
let fingerDown = false;
let automaticPosition = 0;
let expectedScroll = 0;
let panel;
let scroll;
let previousFocus;
const number = new Intl.NumberFormat("ru");

function formatPlayTime(milliseconds) {
  const seconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) return `${number.format(Math.floor(minutes / 60))} ч ${minutes % 60} мин`;
  return minutes ? `${minutes} мин ${seconds % 60} сек` : `${seconds} сек`;
}

function renderStats() {
  const locals = [state, ...Object.values(state.global.snapshots)];
  const attempts = locals.reduce((sum, level) =>
    sum + Object.keys(level.digits).length + (level.sentNumbers?.length ?? 0) * 4, 0);
  const ads = locals.reduce((sum, level) => sum + (level.slot.adDefense?.closedWindows ?? 0), 0);
  const { activeMs, spent, paid, wins, losses, jackpots, hits, partial } = state.global.playStatistics;
  const observed = (value, format = number.format) => partial && !value ? "—" : format(value);
  const groups = [
    ["Обслуживание клиента", [
      ["Активное время в игре", observed(activeMs, formatPlayTime)],
      ["Пройдено испытаний", attempts],
      ["Получено достижений", Object.values(state.achievements).filter(Boolean).length],
    ]],
    ["Финансовая деятельность", [
      ["Выиграно раундов", observed(wins)],
      ["Проиграно раундов", observed(losses)],
      ["Количество джекпотов", observed(jackpots)],
      ["Потрачено монет", observed(spent)],
      ["Выиграно монет", observed(paid)],
    ]],
    ["Моральный ущерб", [
      ["Ударов по Валере", observed(hits)],
      ["Рекламных окон закрыто", observed(ads)],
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

function position() {
  const blocks = [...scroll.children];
  const block = blocks.findLastIndex(section => section.offsetTop <= scroll.scrollTop + 1);
  const section = blocks[Math.max(0, block)];
  return { block: Math.max(0, block), fraction: Math.max(0, scroll.scrollTop - section.offsetTop) / Math.max(1, section.offsetHeight) };
}

function remember() {
  const session = state.global.credits;
  if (!session?.mode || panel.hidden) return;
  Object.assign(session, position());
  save();
}

function move(top) {
  scroll.scrollTop = top;
  expectedScroll = scroll.scrollTop;
}

function restorePosition(session) {
  const section = scroll.children[session.block] ?? scroll.children[0];
  move(section.offsetTop + section.offsetHeight * (session.fraction ?? 0));
  automaticPosition = scroll.scrollTop;
}

function updateButtons(session) {
  $("credits-exit").hidden = session.mode === "first" && session.elapsed < CONFIG.credits.EXIT_AFTER_MS;
  $("credits-pause").hidden = session.mode === "replay" || session.reachedEnd === true;
  $("credits-pause").textContent = session.paused ? "Продолжить прокрутку" : "Пауза";
  $("credits-pause").setAttribute("aria-pressed", String(session.paused));
}

function animate(now) {
  const session = state.global.credits;
  if (panel.hidden || !session?.mode || document.hidden) return;
  const delta = lastFrame === undefined ? 0 : Math.min(100, now - lastFrame);
  lastFrame = now;
  session.elapsed += delta;
  if (session.elapsed >= CONFIG.credits.EXIT_AFTER_MS && $("credits-exit").hidden) updateButtons(session);
  if (session.mode === "first" && !session.reachedEnd && !session.paused && !fingerDown && now >= manualUntil) {
    const end = scroll.scrollHeight - scroll.clientHeight;
    const statisticsStart = Math.min($("credits-results").offsetTop, end);
    const readingStats = automaticPosition >= statisticsStart;
    const speed = readingStats ? scroll.clientHeight / CONFIG.credits.STATS_VIEWPORT_MS : statisticsStart / CONFIG.credits.SCROLL_MS;
    automaticPosition = Math.min(readingStats ? end : statisticsStart, automaticPosition + delta * speed);
    move(automaticPosition);
    if (automaticPosition >= end) {
      session.reachedEnd = true;
      updateButtons(session);
    }
  }
  if (now - lastSaved >= CONFIG.credits.SAVE_INTERVAL_MS) {
    remember();
    lastSaved = now;
  }
  frame = requestAnimationFrame(animate);
}

function display() {
  const session = state.global.credits;
  previousFocus = document.activeElement;
  $("credits-player").textContent = personalization.name ?? "Вы";
  renderStats();
  updateButtons(session);
  panel.hidden = false;
  for (const sibling of panel.parentElement.children) if (sibling !== panel) sibling.inert = true;
  restorePosition(session);
  manualUntil = 0;
  lastFrame = undefined;
  lastSaved = performance.now();
  syncMusicZone("credits");
  scroll.focus({ preventScroll: true });
  frame = requestAnimationFrame(animate);
}

export function openCredits(replay) {
  const block = replay ? 3 : 0;
  state.global.credits = {
    mode: replay ? "replay" : "first", block, fraction: 0, elapsed: 0,
    paused: !replay && matchMedia("(prefers-reduced-motion: reduce)").matches,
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
  const manual = () => { manualUntil = performance.now() + CONFIG.credits.MANUAL_PAUSE_MS; };
  scroll.addEventListener("scroll", () => {
    if (scroll.scrollTop === expectedScroll) return;
    automaticPosition = scroll.scrollTop;
    manual();
  }, { passive: true });
  scroll.addEventListener("touchstart", () => { fingerDown = true; manual(); }, { passive: true });
  for (const event of ["touchend", "touchcancel"]) {
    scroll.addEventListener(event, () => { fingerDown = false; manual(); }, { passive: true });
  }
  scroll.addEventListener("wheel", manual, { passive: true });
  $("credits-pause").addEventListener("click", () => {
    const session = state.global.credits;
    session.paused = !session.paused;
    manualUntil = 0;
    updateButtons(session);
    remember();
  });
  $("credits-exit").addEventListener("click", () => {
    const first = state.global.credits.mode === "first";
    delete state.global.credits.mode;
    if (first) {
      state.events.creditsReturned = true;
      state.events.thirdAfterCredits = { cursor: 0, nextAt: Date.now() + 2000 };
    }
    save();
    cancelAnimationFrame(frame);
    panel.hidden = true;
    fingerDown = false;
    for (const sibling of panel.parentElement.children) if (sibling !== panel) sibling.inert = false;
    renderScreen();
    (first ? $("chat-log") : previousFocus)?.focus({ preventScroll: true });
  });
  $("credits-replay").addEventListener("click", () => {
    $("achievement-dialog").close();
    openCredits(true);
    previousFocus = $("achievement-paper");
  });
  globalThis.addEventListener?.("pagehide", remember);
  globalThis.addEventListener?.("resize", () => {
    if (!panel.hidden) restorePosition(state.global.credits);
  });
  document.addEventListener("visibilitychange", () => {
    if (panel.hidden) return;
    cancelAnimationFrame(frame);
    lastFrame = undefined;
    panel.classList.toggle("credits-background", document.hidden);
    if (document.hidden) remember();
    else frame = requestAnimationFrame(animate);
  });
}
