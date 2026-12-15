import { recordEvent } from "./achievements.js";
import { initChatEvents, markChatRead } from "./chat-events.js";
import { CHAT_TEXT, SUPPORT_STAFF, SUPPORT_GRANTS } from "./content/chat.js";
import { SCRITCHY_AD } from "./content/valera-ads.js";
import { CONFIG } from "../game.config.js";
import { CONTENT, WELCOME_HINT, RECOVERY_HINT } from "./content.js";
import { $, button } from "./dom.js";
import { renderScreen, selectTab } from "./navigation-hooks.js";
import { state, save } from "./state.js";
import { minimumCost, credit } from "./economy.js";
import { chatScript, advanceStory } from "./story.js";
import { activeRoundGame } from "./rules.js";

let replyTimeout;
let composerRevision = 0;
let firstUnread;

function closeChat() {
  firstUnread = undefined;
}

function chatComposer(script) {
  const storyOrPending = state.support.pending ?? script[state.chatStep];
  const request = storyOrPending ? null : supportRequest();
  const current = storyOrPending ?? request;
  const waiting = state.replyAt !== null || state.nextPhraseAt !== null;
  return { current, waiting, canSend: Boolean(current) && !waiting, request };
}

function renderSupportShortcut() {
  const { canSend, request } = chatComposer(chatScript());
  const hidden = Boolean(activeRoundGame(state)) || !(canSend && request);
  $("wheel-help").hidden = hidden;
  $("challenge-help").hidden = hidden;
}

function scritchyAd() {
  const row = document.createElement("article");
  row.className = "message scritchy-ad";
  const banner = document.createElement("div");
  banner.className = "scritchy-ad-banner";
  const headline = document.createElement("strong");
  headline.textContent = SCRITCHY_AD.banner;
  const ticket = document.createElement("span");
  ticket.className = "scritchy-ad-ticket";
  ticket.setAttribute("aria-hidden", "true");
  for (const asset of ["scratch-bell.png", "scratch-candy.png", "scratch-bell.png"]) {
    const icon = new Image();
    icon.src = "assets/images/games/" + asset;
    icon.alt = "";
    ticket.append(icon);
  }
  banner.append(headline, ticket);
  const label = document.createElement("span");
  label.className = "scritchy-ad-label";
  label.textContent = SCRITCHY_AD.label;
  const heading = document.createElement("strong");
  heading.textContent = SCRITCHY_AD.title;
  const body = document.createElement("p");
  body.textContent = SCRITCHY_AD.text;
  const action = button(SCRITCHY_AD.action, "scritchy-ad-action", () => selectTab("scratch"));
  row.append(banner, label, heading, body, action);
  return row;
}

function message(type, text, typing = false, speaker) {
  if (type === SCRITCHY_AD.type) return scritchyAd();
  const row = document.createElement("div");
  const [name, asset] = type === "bot" ? SUPPORT_STAFF[speaker ?? "desk"] : type === "guest" ? [speaker, "avatar-guest.png"] : [type === "system" ? "Система" : CHAT_TEXT.SPEAKER_USER];
  row.className = `message ${type}${typing ? " typing" : ""}`;
  const bubble = document.createElement("p");
  bubble.className = "bubble";
  bubble.textContent = text;
  bubble.setAttribute("aria-label", name + ". " + text);
  if (asset) {
    const avatar = new Image();
    avatar.src = "assets/images/chat/" + asset;
    avatar.alt = "";
    row.append(avatar);
    if (!typing) {
      const label = document.createElement("strong");
      label.className = "chat-speaker";
      label.textContent = name;
      bubble.prepend(label);
    }
  }
  row.append(bubble);
  return row;
}

function renderChat() {
  const revision = ++composerRevision;
  const openingUnread = state.unread > 0;
  if (openingUnread) {
    firstUnread = state.incoming.filter(entry => entry.type !== "system").at(-state.unread);
  }
  markChatRead();
  const script = chatScript();
  const log = $("chat-log");
  const composer = $("composer");
  const rows = [message("bot", CONTENT.TEXTS.CHAT_GREETING)];
  const previousScroll = log.scrollTop;
  let divider;
  function appendIncoming(entry) {
    if (entry === firstUnread) {
      divider = document.createElement("div");
      divider.className = "chat-unread-divider";
      divider.textContent = CHAT_TEXT.UNREAD;
      rows.push(divider);
    }
    rows.push(message(entry.type, entry.text, false, entry.name));
  }
  const showPassword = state.storyComplete;
  for (let index = 0; index <= state.chatStep; index++) {
    const requests = state.support.messages.map((request, order) => ({ request, order })).filter(entry => entry.request.chatStep === index);
    const incoming = state.incoming.filter(entry => entry.chatStep === index);
    for (const { request, order } of requests) {
      for (const entry of incoming.filter(item => item.order === order)) appendIncoming(entry);
      rows.push(message("user", request.userText), message("bot", request.botReply));
    }
    for (const entry of incoming.filter(item => !requests.some(request => request.order === item.order))) appendIncoming(entry);
    if (index === state.chatStep) break;
    const entry = script[index];
    if (!entry) continue;
    rows.push(message("user", entry.userText), message("bot", entry.botReply, false, entry.speaker));
    if (entry.action === "givePassword" && showPassword) rows.push(message("bot", CONTENT.TEXTS.FINAL.replace("[PASSWORD]", () => state.password), false, "archive"));
  }
  const { current, waiting, canSend } = chatComposer(script);
  if (current && state.replyAt !== null) rows.push(message("user", current.userText), message("bot", CHAT_TEXT.TYPING, true, current.speaker));
  log.replaceChildren(...rows);
  const submit = () => {
    if (canSend && revision === composerRevision) sendMessage();
  };
  const phrase = button(canSend ? current.userText : "", "phrase", submit);
  if (!canSend) phrase.setAttribute("aria-label", waiting ? CHAT_TEXT.WAIT : CHAT_TEXT.NO_PHRASE);
  const send = button("➤", "button green send", submit);
  send.setAttribute("aria-label", CHAT_TEXT.SEND);
  phrase.disabled = send.disabled = !canSend;
  composer.replaceChildren(phrase, send);
  const completed = $("chat-completed");
  completed.textContent = CHAT_TEXT.COMPLETE;
  completed.hidden = !state.storyComplete;
  log.scrollTop = divider ? (openingUnread ? divider.offsetTop : previousScroll) : log.scrollHeight;
}

function sendMessage() {
  if (state.replyAt !== null || state.nextPhraseAt !== null) return;
  const entry = chatScript()[state.chatStep];
  if (!entry) { sendSupportRequest(); return; }
  if (state.chatStep === CONTENT.CHAT_SCRIPT_NO_JACKPOT.length) {
    state.numberSent = true;
  }

  startReply();
}

function sendSupportRequest() {
  if (state.support.pending || state.replyAt !== null || state.nextPhraseAt !== null) return;
  const request = supportRequest();
  if (!request) return;
  if (request.recoveryHint) state.recoveryHintUsed = true;
  if (request.welcomeHint) state.welcomeHintUsed = true;
  if (request.coins > 0) state.support.requestedAtZero = true;
  state.support.pending = { ...request, chatStep: state.chatStep };
  startReply();
}

function startReply() {
  state.replyAt = Date.now() + CONFIG.chat.CHAT_TYPING_DELAY_MS;
  save();
  renderChat();
  scheduleReply();
}

function finishReply() {
  if (state.replyAt === null) return;
  clearTimeout(replyTimeout);
  if (state.support.pending) {
    const request = state.support.pending;
    credit(request.coins);
    if (request.coins > 0) {
      state.recoveryReplies++;
      recordEvent("support");
    }
    state.support.messages.push(request);
    state.support.pending = null;
  } else {
    const wasComplete = state.storyComplete;
    advanceStory(state);
    if (state.storyComplete && !wasComplete) recordEvent("story");
  }
  const needsPhrase = chatScript()[state.chatStep] || state.gamesUnlocked;
  state.nextPhraseAt = needsPhrase ? Date.now() + CONFIG.chat.NEXT_PHRASE_MS : null;
  state.replyAt = null;
  save();
  renderScreen();
  scheduleReply();
}

function scheduleReply() {
  clearTimeout(replyTimeout);
  const deadline = state.replyAt ?? state.nextPhraseAt;
  if (deadline === null) return;
  const remaining = deadline - Date.now();
  if (remaining > 0) {
    replyTimeout = setTimeout(scheduleReply, remaining);
  } else if (state.replyAt !== null) {
    finishReply();
  } else {
    state.nextPhraseAt = null;
    save();
    if (state.activeTab === "chat" && state.agreement.accepted) renderChat();
    else renderSupportShortcut();
  }
}

function supportRequest() {
  if (!state.gamesUnlocked) return null;
  if (!state.cardActivated) {
    if (state.welcomeHintUsed) return null;
    return {
      coins: 0,
      welcomeHint: true,
      userText: WELCOME_HINT,
      botReply: CHAT_TEXT.WELCOME_REPLY
    };
  }
  if (state.balance >= minimumCost(state.support.game) || state.pendingSpin || state.slot.round?.endAt) return null;
  if (state.recoveryCards.some(card => !card.redeemed)) {
    if (!state.recoveryHintUsed && !state.welcomeHintUsed) {
      return { coins: 0, recoveryHint: true, userText: RECOVERY_HINT, botReply: CHAT_TEXT.RECOVERY_REPLY };
    }
    return null;
  }
  if (state.balance !== 0 || state.support.requestedAtZero) return null;
  const coins = state.recoverySupport || state.recoveryCards.length >= CONFIG.cards.LIMIT ? CONFIG.cards.RECOVERY_COINS : CONFIG.economy.SUPPORT_COINS;
  const grant = SUPPORT_GRANTS[state.recoveryReplies % SUPPORT_GRANTS.length];
  const botReply = grant + (/[.!?]$/.test(grant) ? " " : ". ") + `Начислено ${coins} монет.`;
  return { coins, recovery: true, userText: CHAT_TEXT.MORE_COINS, botReply };
}

function cancelReply() {
  clearTimeout(replyTimeout);
}

function initChat() {
  initChatEvents(renderChat);
}

export { renderChat, closeChat, renderSupportShortcut, initChat, scheduleReply, cancelReply };
