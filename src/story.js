import { CONFIG } from "../game.config.js";
import { CHAT } from "./content/chat.js";
import { credit } from "./economy.js";
import { state, issueArchivePassword } from "./state.js";
import { giftNumber } from "./progression.js";
import { personalization } from "./personalization.js";

function personalize(entry) {
  const { name, gender } = personalization;
  return {
    ...entry,
    userText: (gender === "female" && entry.femaleUserText) || entry.userText,
    botReply: (name && entry.namedReply?.(name)) || (gender === "female" && entry.femaleBotReply) || entry.botReply
  };
}

function chatScript() {
  if (state.global.current > 1) return [];
  const intro = state.welcomeCardCount ? CHAT.CHAT_SCRIPT_NO_JACKPOT : CHAT.CHAT_SCRIPT_NO_JACKPOT.map(entry => entry.withoutCard ? { ...entry, botReply: entry.withoutCard } : entry);
  const number = giftNumber();
  if (!number || state.events.firstEnding || (!state.numberSent && state.chatStep <= intro.length && !state.storyComplete)) return intro.map(personalize);
  const [first, ...rest] = CHAT.CHAT_SCRIPT_WITH_JACKPOT;
  return [...intro, { ...first, userText: number }, ...rest].map(personalize);
}

function advanceStory(state) {
  const action = chatScript()[state.chatStep]?.action;
  if (action === "unlockGames") {
    state.gamesUnlocked = true;
    if (!state.welcomeCardCount) credit(CONFIG.cards.CARD_COINS);
  }
  state.chatStep++;
  if (action === "givePassword") {
    issueArchivePassword(state);
    state.storyComplete = true;
  }
}

export { chatScript, advanceStory };
