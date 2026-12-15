import { CHAT } from "./content/chat.js";
import { GAMES } from "./content/games.js";

export const CONTENT = { ...CHAT, ...GAMES };
export * from "./content/chat.js";
export * from "./content/games.js";
export * from "./content/cards.js";
export * from "./content/loader.js";
