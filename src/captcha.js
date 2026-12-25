import { CAPTCHA_TEXT } from "./content/captcha.js";
import { CONFIG } from "../game.config.js";
import { $ } from "./dom.js";
import { renderScreen } from "./navigation-hooks.js";
import { state, save } from "./state.js";

const rules = [
  [CAPTCHA_TEXT.RULE_LENGTH(CONFIG.captcha.CAPTCHA_MIN_LENGTH, CONFIG.captcha.CAPTCHA_MAX_LENGTH), (text) => {
    const length = [...text].length;
    return length >= CONFIG.captcha.CAPTCHA_MIN_LENGTH && length <= CONFIG.captcha.CAPTCHA_MAX_LENGTH;
  }],
  [CAPTCHA_TEXT.RULE_A, (text) => /а/iu.test(text)],
  [CAPTCHA_TEXT.RULE_EVEN, (text) => [...text].length % 2 === 0],
  [CAPTCHA_TEXT.RULE_DIGIT, (text) => /\d/u.test(text)],
  [CAPTCHA_TEXT.RULE_SUM(CONFIG.captcha.CAPTCHA_DIGIT_SUM), (text) =>
    (text.match(/\d/gu) || []).reduce((sum, digit) => sum + Number(digit), 0) === CONFIG.captcha.CAPTCHA_DIGIT_SUM],
  [CAPTCHA_TEXT.RULE_UPPER, (text) => /\p{Lu}/u.test([...text].slice(1).join(""))],
  [CAPTCHA_TEXT.RULE_WORD, (text) => !/пароль/iu.test(text)]
];

function renderRules(passed = 0, failed = -1) {
  const list = $("rules");
  const visible = rules.slice(0, state.rulesShown);
  while (list.children.length > visible.length) list.lastElementChild.remove();
  visible.forEach(([label], index) => {
    let item = list.children[index];
    if (!item) {
      item = document.createElement("li");
      item.textContent = `${index + 1}. ${label}`;
      list.append(item);
    }
    item.className = index === failed ? "failed" : index < passed ? "passed" : "";
  });
}

function initCaptcha() {
  $("seed").textContent = state.seed;
  $("captcha-input").value = state.draft;
  $("captcha-input").removeAttribute("aria-invalid");
  $("captcha-error").textContent = "";
  const checked = rules.slice(0, state.rulesShown - 1);
  const firstFailure = checked.findIndex(([, check]) => !check(state.draft));
  const passed = firstFailure === -1 ? checked.length : firstFailure;
  renderRules(state.draft.startsWith(state.seed) ? passed : 0);
}

function bindCaptcha() {
  $("captcha-input").addEventListener("input", (event) => {
    state.draft = event.target.value;
    save();
  });

  $("captcha-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("captcha-input");
    const password = input.value;
    const hasSeed = password.startsWith(state.seed);
    const failed = rules.slice(0, state.rulesShown).findIndex(([, check]) => !check(password));
    if (!hasSeed || failed !== -1) {
      const message = hasSeed ? rules[failed][0] : CAPTCHA_TEXT.SEED_ERROR(state.seed);
      input.setAttribute("aria-invalid", "true");
      $("captcha-error").textContent = message;
      renderRules(hasSeed ? failed : 0, hasSeed ? failed : -1);
      return;
    }
    input.removeAttribute("aria-invalid");
    $("captcha-error").textContent = "";
    const passed = state.rulesShown;

    if (passed === rules.length) {
      state.captchaDone = true;
      state.currentScreen = "cabinet";
      save();
      renderScreen();
      $("composer").querySelector("button")?.focus();
      return;
    }

    state.rulesShown += 1;
    save();
    renderRules(passed);
  });
}

export { initCaptcha, bindCaptcha };
