import { AGREEMENT, AGREEMENT_TEXT } from "./content/agreement.js";
import { $ } from "./dom.js";
import { renderScreen } from "./navigation-hooks.js";
import { state, save } from "./state.js";

const ACCEPT_ON_ATTEMPT = 4;
let displayedProgress;

function setupLastAgreement(item, check, progress) {
  // Completion stays saved even if the player later unchecks the box.
  if (check.checked || progress.accepted) progress.escapeAttempts = ACCEPT_ON_ATTEMPT;
  if (progress.escapeAttempts >= ACCEPT_ON_ATTEMPT) return;
  item.classList.add("agreement-escape");
  item.classList.toggle("on-right", progress.escapeAttempts % 2 === 1);
  let moving = false;
  // Native label activation and Space both produce one input click.
  check.addEventListener("click", event => {
    if (moving) {
      event.preventDefault();
      return;
    }
    if (progress.escapeAttempts >= ACCEPT_ON_ATTEMPT) return;
    moving = true;
    progress.escapeAttempts = (progress.escapeAttempts ?? 0) + 1;
    item.classList.toggle("on-right", progress.escapeAttempts % 2 === 1);
    if (progress.escapeAttempts < ACCEPT_ON_ATTEMPT) {
      event.preventDefault();
      save();
    }
    // The final click uses the normal change handler and save.
    Promise.allSettled(check.getAnimations().map(animation => animation.finished))
      .then(() => { moving = false; });
  });
}

export function renderAgreement() {
  const progress = state.agreement;
  const list = $("agreement-items");
  if (displayedProgress !== progress) {
    list.replaceChildren();
    displayedProgress = progress;
  }
  const visible = AGREEMENT.slice(0, progress.revealed);
  while (list.children.length > visible.length) list.lastElementChild.remove();
  visible.forEach((text, index) => {
    if (list.children[index]) {
      list.children[index].firstChild.checked = Boolean(progress.checked[index]);
      return;
    }
    const item = document.createElement("label");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = Boolean(progress.checked[index]);
    check.addEventListener("change", () => {
      progress.checked[index] = check.checked;
      const reveal = check.checked && index + 1 === progress.revealed && progress.revealed < AGREEMENT.length;
      if (reveal) progress.revealed++;
      save();
      if (reveal) {
        renderAgreement();
        check.focus();
        list.lastElementChild.classList.add("agreement-new");
        list.lastElementChild.scrollIntoView({ block: "nearest" });
      }
      updateContinue();
    });
    if (index === AGREEMENT.length - 1) {
      const caption = document.createElement("span");
      caption.textContent = text;
      item.append(check, caption);
      setupLastAgreement(item, check, progress);
    } else {
      item.append(check, text);
    }
    list.append(item);
  });
  updateContinue();
}

function updateContinue() {
  $("agreement-next").disabled = !AGREEMENT.every((_, index) => state.agreement.checked[index]);
}

export function initAgreement() {
  $("agreement-title").textContent = AGREEMENT_TEXT.TITLE;
  $("agreement-edition").textContent = AGREEMENT_TEXT.EDITION;
  $("agreement-next").textContent = AGREEMENT_TEXT.CONTINUE;
  $("agreement-next").addEventListener("click", () => {
    if (!AGREEMENT.every((_, index) => state.agreement.checked[index])) return;
    state.agreement.accepted = true;
    save();
    renderScreen();
    $("composer").querySelector("button")?.focus();
  });
}
