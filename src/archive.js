import { CONFIG } from "./settings.js";
import { $ } from "./dom.js";
import { state, save, switchLevel, finishArchive } from "./state.js";


const lines = [
  "Чтение содержимого архива...", "Проверка пароля...", "Извлечение файлов...",
  "Восстановление данных клиента...", "Подготовка подарка...", "Запуск приложения..."
];

export function startUnpacking(input, now = Date.now()) {
  const { current, unlocked } = state.global;
  if (!state.storyComplete || current >= CONFIG.levels.length || unlocked.includes(current + 1) ||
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

export function initArchive(render, showLevelLoading, headerBlocked = () => false) {
  const disk = $("usb-dialog"), form = $("zip-form"), code = $("zip-code");
  const picker = $("level-picker");
  let timer;
  let transitioning = false;
  function fit() {
    if (!disk.open) return;
    const viewport = globalThis.visualViewport;
    const height = viewport?.height ?? globalThis.innerHeight;
    disk.style.setProperty("--disk-height", height + "px");
    disk.style.setProperty("--disk-top", ((viewport?.offsetTop ?? 0) + height / 2) + "px");
  }
  globalThis.visualViewport?.addEventListener("resize", fit);
  globalThis.visualViewport?.addEventListener("scroll", fit);
  globalThis.addEventListener?.("resize", fit);

  function show(panel) {
    $("disk-title").textContent = { files:"Съёмный диск (E:)", password:"Ввод пароля", unpack:"Распаковка Подарок.zip" }[panel];
    $("disk-files").hidden = panel !== "files";
    form.hidden = panel !== "password";
    $("extract").hidden = panel !== "unpack";
    $("disk-close").disabled = panel === "unpack";
    $("zip-error").textContent = "";
    code.value = "";
    if (!disk.open) disk.showModal();
    fit();
    if (panel === "password") code.focus({ preventScroll: true });
    if (panel === "files") $("zip-file").focus();
  }

  function go(target, extract = false) {
    const from = state.global.current;
    if (transitioning || !(extract ? finishArchive() : switchLevel(target))) return false;
    picker.open = false;
    const loadingDuration = extract ? CONFIG.loader.FIRST_VISIT_MS
      : disk.open ? CONFIG.loader.ARCHIVE_REVISIT_MS : 0;
    const enter = () => {
      if (disk.open) disk.close();
      if ($("achievement-dialog").open) $("achievement-dialog").close();
      if (loadingDuration) showLevelLoading(target, render, loadingDuration);
      else render();
    };
    if (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      enter();
      return true;
    }

    transitioning = true;
    const options = { duration: CONFIG.archive.ZOOM_MS, easing: "cubic-bezier(.36,.02,.22,1)", fill: "forwards" };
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
      if (!forwardFromMenu) enter();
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
    if (transitioning || $("disk-close").disabled) return;
    if (!form.hidden) show("files");
    else disk.close();
  }
  $("usb-drive").addEventListener("click", () => {
    if (!state.storyComplete || state.global.current >= CONFIG.levels.length) return;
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
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (form.hidden || state.events.unpack) return;
    if (!startUnpacking(code.value)) {
      $("zip-error").textContent = code.value.trim() === state.password ? "Не удалось сохранить прогресс." : "Неверный пароль.";
      code.focus();
      code.select();
      return;
    }
    code.blur();
    resume();
  });
  $("extract-retry").addEventListener("click", resume);
  $("level-title").addEventListener("click", () => {
    if (headerBlocked()) return;
    if (state.global.current > 1) go(state.global.current - 1);
    else if (state.global.unlocked.length > 1) picker.open = !picker.open;
  });
  $("level-options").addEventListener("click", event => {
    const option = event.target.closest("button[data-level]");
    if (option && !headerBlocked()) go(Number(option.dataset.level));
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
