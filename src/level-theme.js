import { $ } from "./dom.js";

const themeColors = ["#211047", "#08285c", "#39170f", "#2d1f09"];

export function setLevelTheme(level) {
  document.documentElement?.setAttribute?.("data-level", String(level));
  $("game-theme-color").content = themeColors[level - 1] ?? themeColors[0];
}
