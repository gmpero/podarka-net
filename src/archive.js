import { CONFIG } from "./settings.js";
import { $ } from "./dom.js";
import { state, save, switchLevel, finishArchive } from "./state.js";
import { levelPickerAvailable, archiveAvailable } from "./levels.js";


const lines = [
  "Чтение содержимого архива...", "Проверка пароля...", "Извлечение файлов...",
  "Восстановление данных клиента...", "Подготовка подарка...", "Запуск приложения..."
];

export function startUnpacking(input, now = Date.now()) {
  const { current, unlocked } = state.global;
  if (!archiveAvailable(state) || current >= CONFIG.levels.length || unlocked.includes(current + 1) ||
      state.events.unpack || input.trim() === CONFIG.story.FINAL_PASSWORD || input.trim() !== state.password) return false;
  state.events.unpack = { start: now, end: now + CONFIG.archive.UNPACK_MS };
  if (save()) return true;
  delete state.events.unpack;
  return false;
}

export function extractionStatus({ start, end }, now = Date.now()) {
  const ratio = Math.max(0, Math.min(1, (now - start) / (end - start)));
  return { percent: Math.floor(ratio * 100), line: lines[Math.min(lines.length - 1, Math.floor(ratio * lines.length))] };
}

function visibleArea() {
  const viewport = globalThis.visualViewport;
  return {
    height: viewport?.height ?? globalThis.innerHeight,
    width: viewport?.width ?? globalThis.innerWidth,
    top: viewport?.offsetTop ?? 0,
  };
}

function keyboardClosed(beforeFocus, afterBlur) {
  const keyboardWasVisible = beforeFocus.height - afterBlur.height > 32;
  if (!keyboardWasVisible && !globalThis.matchMedia?.("(pointer: coarse)").matches) return;
  return new Promise(resolve => {
    const started = performance.now();
    let unchangedSince = started;
    let previous = afterBlur;
    function check() {
      const current = visibleArea();
      const now = performance.now();
      if (Math.abs(current.height - previous.height) > 1 || Math.abs(current.top - previous.top) > 1 ||
          Math.abs(current.width - previous.width) > 1) {
        unchangedSince = now;
        previous = current;
      }
      const restored = current.height >= beforeFocus.height - 24 || Math.abs(current.width - beforeFocus.width) > 24;
      const settled = now - unchangedSince >= 120;
      if (now - started >= 950 || (restored && settled && now - started >= (keyboardWasVisible ? 0 : 400))) resolve();
      else setTimeout(check, 40);
    }
    check();
  });
}

export function initArchive(render, showLevelLoading, headerBlocked = () => false, beginLevelMusic = () => undefined) {
  const disk = $("usb-dialog"), form = $("zip-form"), code = $("zip-code");
  const picker = $("level-picker");
  let timer;
  let transitioning = false;
  let awaitingKeyboard = false;
  let passwordViewport;
  function fit() {
    if (!disk.open) return;
    const { height, top } = visibleArea();
    disk.style.setProperty("--disk-height", height + "px");
    disk.style.setProperty("--disk-top", (top + height / 2) + "px");
  }
  globalThis.visualViewport?.addEventListener("resize", fit);
  globalThis.visualViewport?.addEventListener("scroll", fit);
  globalThis.addEventListener?.("resize", fit);

  function show(panel) {
    const diskName = state.global.current === 3 ? "Золотая флешка (E:)" : "Съёмный диск (E:)";
    $("disk-title").textContent = { files: diskName, password:"Ввод пароля", unpack:"Распаковка Подарок.zip" }[panel];
    $("disk-files").hidden = panel !== "files";
    form.hidden = panel !== "password";
    $("extract").hidden = panel !== "unpack";
    $("disk-close").disabled = panel === "unpack";
    $("zip-error").textContent = "";
    code.value = "";
    if (!disk.open) disk.showModal();
    fit();
    if (panel === "password") {
      passwordViewport = visibleArea();
      code.focus({ preventScroll: true });
    }
    if (panel === "files") $("zip-file").focus();
  }

  function go(target, extract = false) {
    const from = state.global.current;
    if (transitioning || !(extract ? finishArchive() : switchLevel(target))) return false;
    picker.open = false;
    const loadingDuration = extract ? CONFIG.loader.FIRST_VISIT_MS
      : disk.open ? CONFIG.loader.ARCHIVE_REVISIT_MS : 0;
    const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const zoomDuration = reducedMotion ? 0 : CONFIG.archive.ZOOM_MS;
    const finishMusic = beginLevelMusic(from, target, zoomDuration + loadingDuration);
    const complete = () => {
      finishMusic?.();
      render();
    };
    const enter = () => {
      if (disk.open) disk.close();
      if ($("achievement-dialog").open) $("achievement-dialog").close();
      if (loadingDuration) showLevelLoading(target, complete, loadingDuration);
      else complete();
    };
    if (reducedMotion) {
      enter();
      return true;
    }

    transitioning = true;
    const options = { duration: zoomDuration, easing: "cubic-bezier(.36,.02,.22,1)", fill: "forwards" };
    let animation;
    let game;
    const forwardFromMenu = !disk.open && target > from;
    if (disk.open) {
      const bounds = ({ left, top, width, height }) => ({
        left: left + "px", top: top + "px", width: width + "px", height: height + "px",
      });
      animation = disk.animate([
        { ...bounds(disk.getBoundingClientRect()), borderRadius: getComputedStyle(disk).borderRadius },
        { ...bounds(disk.closest(".game").getBoundingClientRect()), borderRadius: "0" },
      ], options);
      disk.classList.add("archive-expanding");
    } else {
      game = document.querySelector(".game");
      game.inert = true;
      if (forwardFromMenu) render();
      const full = { transform: "scale(1)", opacity: 1 };
      const small = { transform: "scale(.38)", opacity: 0 };
      animation = game.animate(forwardFromMenu ? [small, full] : [full, small], options);
    }
    function finishTransition() {
      if (game) game.inert = false;
      if (forwardFromMenu) complete();
      else enter();
      animation.cancel();
      disk.classList.remove("archive-expanding");
      transitioning = false;
    }
    animation.finished.then(finishTransition, finishTransition);
    return true;
  }

  function tick() {
    clearTimeout(timer);
    const unpack = state.events.unpack;
    if (!unpack) return;
    const { percent, line } = extractionStatus(unpack);
    if ($("extract-line").textContent !== line) $("extract-line").textContent = line;
    $("extract-bar").value = percent;
    $("extract-percent").textContent = percent + "%";
    if (percent < 100) {
      timer = setTimeout(tick, 100);
    } else if (!go(state.global.current + 1, true)) {
      $("extract-line").textContent = "Не удалось сохранить переход.";
      $("extract-retry").hidden = false;
      $("disk-close").disabled = false;
    }
  }

  function resume() {
    if (!state.events.unpack) return;
    $("extract-retry").hidden = true;
    show("unpack");
    tick();
  }
  function closePanel() {
    if (transitioning || awaitingKeyboard || $("disk-close").disabled) return;
    if (!form.hidden) show("files");
    else disk.close();
  }
  $("usb-drive").addEventListener("click", () => {
    if (!archiveAvailable(state)) return;
    state.events.diskFound = true;
    save();
    if (state.events.unpack) resume();
    else show("files");
  });
  $("zip-file").addEventListener("click", () => {
    if (transitioning) return;
    const target = state.global.current + 1;
    if (state.global.unlocked.includes(target)) go(target);
    else show("password");
  });
  $("disk-close").addEventListener("click", closePanel);
  $("zip-cancel").addEventListener("click", closePanel);
  disk.addEventListener("cancel", event => { event.preventDefault(); closePanel(); });
  code.addEventListener("input", () => { $("zip-error").textContent = ""; });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (form.hidden || awaitingKeyboard || state.events.unpack) return;
    const password = code.value.trim();
    if (password !== state.password || password === CONFIG.story.FINAL_PASSWORD) {
      $("zip-error").textContent = "Неверный пароль.";
      code.focus();
      code.select();
      return;
    }
    awaitingKeyboard = true;
    const viewport = visibleArea();
    code.blur();
    await keyboardClosed(passwordViewport, viewport);
    awaitingKeyboard = false;
    if (!startUnpacking(password)) {
      $("zip-error").textContent = "Не удалось сохранить прогресс.";
      code.focus();
      code.select();
      return;
    }
    resume();
  });
  $("extract-retry").addEventListener("click", resume);
  $("level-title").addEventListener("click", () => {
    if (headerBlocked()) return;
    if (state.global.current > 1) go(state.global.current - 1);
    else if (levelPickerAvailable(state)) picker.open = !picker.open;
  });
  $("level-options").addEventListener("click", event => {
    const option = event.target.closest("button[data-level]");
    if (option && levelPickerAvailable(state) && !headerBlocked()) go(Number(option.dataset.level));
  });
  picker.addEventListener("keydown", event => {
    if (event.key === "Escape") picker.open = false;
  });
  document.addEventListener("click", event => {
    if (picker.open && event.target !== $("level-title") && !$("level-title").contains(event.target) &&
        !picker.contains(event.target)) picker.open = false;
  });
  document.addEventListener("game-visible", resume);
}
