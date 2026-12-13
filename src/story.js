import { CONFIG } from "../game.config.js";
import { CHAT } from "./content/chat.js";
import { credit } from "./economy.js";
import { state } from "./state.js";
import { giftNumber } from "./progression.js";

function chatScript() {
  const intro = state.welcomeCardCount ? CHAT.CHAT_SCRIPT_NO_JACKPOT : CHAT.CHAT_SCRIPT_NO_JACKPOT.map(entry => entry.withoutCard ? { ...entry, botReply: entry.withoutCard } : entry);
  const number = giftNumber();
  if (!number) return intro;
  const [first, ...rest] = CHAT.CHAT_SCRIPT_WITH_JACKPOT;
  return [...intro, { ...first, userText: number }, ...rest];
}

function canGivePassword(state) {
  return state.storyComplete;
}

function advanceStory(state) {
  const action = chatScript()[state.chatStep]?.action;
  if (action === "unlockGames") {
    state.gamesUnlocked = true;
    if (!state.welcomeCardCount) credit(CONFIG.cards.CARD_COINS);
  }
  state.chatStep++;
  if (action === "givePassword") {
    state.password = CONFIG.story.ARCHIVE_PASSWORD;
    state.storyComplete = true;
  }
}

export { chatScript, canGivePassword, advanceStory };
