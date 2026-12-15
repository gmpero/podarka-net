import { AGREEMENT, AGREEMENT_TEXT } from "./content/agreement.js";
import { $ } from "./dom.js";
import { renderScreen } from "./navigation-hooks.js";
import { state, save } from "./state.js";

export function renderAgreement() {
  const progress = state.agreement;
  const list = $("agreement-items");
  list.replaceChildren(...AGREEMENT.slice(0, progress.revealed).map((text, index) => {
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
        list.children[index].firstChild.focus();
        list.lastElementChild.classList.add("agreement-new");
        list.lastElementChild.scrollIntoView({ block: "nearest" });
      }
      updateContinue();
    });
    item.append(check, text);
    return item;
  }));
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
