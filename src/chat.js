
import { recordEvent } from "./achievements.js";
import { chooseStoryReply, initChatEvents, markChatRead, pendingStoryNumber, sendStoryNumber, storyChoices, storyInProgress, storyIsAdvancing, storySupportIsTyping, supportReplyDelay } from "./chat-events.js";
import { CHAT_TEXT, SUPPORT_STAFF, SUPPORT_GRANTS } from "./content/chat.js";
import { SCRITCHY_AD } from "./content/valera-ads.js";
import { MATH_AD } from "./content/level-wheel.js";
import { CONFIG } from "../game.config.js";
import { CONTENT, WELCOME_HINT, RECOVERY_HINT } from "./content.js";
import { $, button, reconcileChildren } from "./dom.js";
import { renderScreen, selectTab } from "./navigation-hooks.js";
import { state, save, pendingCycleNumber, completeFreeCycle } from "./state.js";
import { minimumCost, credit } from "./economy.js";
import { chatScript, advanceStory } from "./story.js";
import { activeRoundGame } from "./rules.js";
import { FIRST_RETURNING_PLAYER_GRANT, LEVEL_GRANTS } from "./content/level-story.js";
import { pick } from "./random.js";

let replyTimeout;
let composerRevision = 0;
let firstUnread;
let chatOwner;
let chatRows = new Map();
let composerSignature;

function chatAtBottom(log) {
  return log.scrollHeight - log.clientHeight - log.scrollTop < 32;
}

function resizeChatViewport() {
  const log = $("chat-log");
  const viewport = globalThis.visualViewport;
  const follow = !$("chat").hidden && chatAtBottom(log);
  const height = viewport.scale === 1 ? `${viewport.height}px` : "";
  document.documentElement.style.setProperty("--chat-viewport-height", height);
  if (follow) log.scrollTop = log.scrollHeight;
}

function closeChat() {
  firstUnread = undefined;
  chatOwner = undefined;
}

function chatComposer(script) {
  const storyOrPending = state.support.pending ?? script[state.chatStep];
  const sceneActive = storyInProgress();
  const canRequest = !sceneActive || (state.global.current > 1 && !storyIsAdvancing());
  const request = !storyOrPending && canRequest ? supportRequest() : null;
  const current = storyOrPending ?? (sceneActive ? null : request);
  const waiting = state.replyAt !== null || state.nextPhraseAt !== null || storySupportIsTyping();
  return { current, waiting, canSend: Boolean(current) && !waiting, request };
}

function renderSupportShortcut() {
  const { waiting, request } = chatComposer(chatScript());
  const hidden = Boolean(activeRoundGame(state)) || waiting || !request;
  $("wheel-help").hidden = hidden;
  $("challenge-help").hidden = hidden;
}

function scratchAd(ad) {
  const row = document.createElement("article");
  row.className = "message scritchy-ad";
  const banner = document.createElement("div");
  banner.className = "scritchy-ad-banner";
  const headline = document.createElement("strong");
  headline.textContent = ad.banner;
  const ticket = document.createElement("span");
  ticket.className = "scritchy-ad-ticket";
  ticket.setAttribute("aria-hidden", "true");
  for (const asset of ad.art ?? ["scratch-bell.png", "scratch-candy.png", "scratch-bell.png"]) {
    const icon = new Image();
    icon.src = "assets/images/games/" + asset;
    icon.alt = "";
    ticket.append(icon);
  }
  banner.append(headline, ticket);
  const label = document.createElement("span");
  label.className = "scritchy-ad-label";
  label.textContent = ad.label;
  const heading = document.createElement("strong");
  heading.textContent = ad.title;
  const body = (ad.paragraphs ?? [ad.text]).map(text => {
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    return paragraph;
  });
  const action = button(ad.action, "scritchy-ad-action", () => selectTab("scratch"));
  row.append(banner, label, heading, ...body, action);
  return row;
}

function message(type, text, typing = false, speaker) {
  if (type === SCRITCHY_AD.type) return scratchAd(SCRITCHY_AD);
  if (type === MATH_AD.type) return scratchAd(MATH_AD);
  const automated = type === "automated";
  if (automated) type = "system";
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
  if (automated) {
    const label = document.createElement("strong");
    label.className = "chat-speaker";
    label.textContent = "Автоматическое сообщение";
    bubble.prepend(label);
  }
  row.append(bubble);
  return row;
}

function renderChat(followNewReply = false) {
  const continuing = chatOwner === state;
  if (!continuing) firstUnread = undefined;
  chatOwner = state;
  const openingUnread = state.unread > 0;
  if (openingUnread) {
    firstUnread = state.incoming.filter(entry => !["system", "user"].includes(entry.type)).at(-state.unread);
  }
  markChatRead();
  const script = chatScript();
  const log = $("chat-log");
  const rows = [];
  const nextRows = new Map();
  const nearBottom = chatAtBottom(log);
  const previousLastRow = log.lastElementChild;
  let divider;
  function addRow(key, signature, create) {
    const previous = chatRows.get(key);
    const entry = previous?.signature === signature ? previous : { signature, node: create() };
    nextRows.set(key, entry);
    rows.push(entry.node);
    return entry.node;
  }
  function addMessage(key, type, text, speaker, typing = false) {
    const signature = JSON.stringify([type, text, speaker, typing]);
    addRow(key, signature, () => message(type, text, typing, speaker));
  }
  if (state.global.current === 1) addMessage("greeting", "bot", CONTENT.TEXTS.CHAT_GREETING);
  function appendIncoming(entry) {
    if (entry === firstUnread) {
      divider = addRow("unread", CHAT_TEXT.UNREAD, () => {
        const line = document.createElement("div");
        line.className = "chat-unread-divider";
        line.textContent = CHAT_TEXT.UNREAD;
        return line;
      });
    }
    addMessage(entry, entry.type, entry.text, entry.name);
  }
  const showPassword = state.storyComplete;
  for (let index = 0; index <= state.chatStep; index++) {
    const requests = state.support.messages.map((request, order) => ({ request, order })).filter(entry => entry.request.chatStep === index);
    const incoming = state.incoming.filter(entry => entry.chatStep === index);
    for (const { request, order } of requests) {
      for (const entry of incoming.filter(item => item.order === order)) appendIncoming(entry);
      addMessage(`support:${order}:user`, "user", request.userText);
      (request.botReplies ?? [request.botReply]).forEach((text, reply) => addMessage(`support:${order}:${reply}`, "bot", text));
    }
    for (const entry of incoming.filter(item => !requests.some(request => request.order === item.order))) appendIncoming(entry);
    if (index === state.chatStep) break;
    const entry = script[index];
    if (!entry) continue;
    addMessage(`story:${index}:user`, "user", entry.userText);
    addMessage(`story:${index}:bot`, "bot", entry.botReply, entry.speaker);
    if (entry.action === "givePassword" && showPassword) {
      addMessage("password", "bot", CONTENT.TEXTS.FINAL.replace("[PASSWORD]", () => state.password ?? ""), "archive");
    }
  }
  const { current, waiting, canSend, request } = chatComposer(script);
  const sceneNumber = pendingStoryNumber();
  const cycleNumber = pendingCycleNumber();
  const number = cycleNumber || sceneNumber || (!state.numberSent && current?.action === "sendNumber" ? current.userText : "");
  if (current && state.replyAt !== null) {
    const key = state.support.pending ? `support:${state.support.messages.length}:user` : `story:${state.chatStep}:user`;
    addMessage(key, "user", current.userText);
    addMessage("typing", "bot", CHAT_TEXT.TYPING, current.speaker, true);
  } else if (storySupportIsTyping()) addMessage("typing", "bot", CHAT_TEXT.TYPING, undefined, true);
  reconcileChildren(log, rows);
  chatRows = nextRows;
  renderComposer({ current, waiting, canSend, request, sceneNumber, cycleNumber, number }, continuing);
  const completed = $("chat-completed");
  completed.textContent = CHAT_TEXT.COMPLETE;
  completed.hidden = !state.storyComplete || state.global.current === 2;
  if (followNewReply) log.scrollTop = log.scrollHeight;
  else if (divider && openingUnread) log.scrollTop = divider.offsetTop;
  else if (!continuing || nearBottom || rows.at(-1) !== previousLastRow) log.scrollTop = log.scrollHeight;
}

function renderComposer({ current, waiting, canSend, request, sceneNumber, cycleNumber, number }, continuing) {
  const choices = storyChoices();
  const signature = JSON.stringify([current?.userText, waiting, canSend, request?.userText, sceneNumber, cycleNumber, number, choices]);
  if (continuing && signature === composerSignature) return;
  composerSignature = signature;
  const revision = ++composerRevision;
  const submit = () => {
    if (canSend && revision === composerRevision) sendMessage();
  };
  const phrase = number ? document.createElement("div") : button(canSend ? current.userText : "", "phrase", submit);
  if (number) {
    phrase.className = "phrase phrase-ready";
    phrase.textContent = number;
  } else if (!canSend) phrase.setAttribute("aria-label", waiting ? CHAT_TEXT.WAIT : CHAT_TEXT.NO_PHRASE);
  const replyToStory = index => {
    if (revision === composerRevision && chooseStoryReply(index) && state.activeTab === "chat") renderChat(true);
  };
  const send = button("➤", "button green send", () => {
    if (revision !== composerRevision) return;
    if (cycleNumber) {
      if (completeFreeCycle()) renderScreen();
    } else if (sceneNumber) {
      if (sendStoryNumber()) renderChat(true);
    } else if (choices.length === 1) replyToStory(0);
    else submit();
  });
  send.setAttribute("aria-label", CHAT_TEXT.SEND);
  phrase.disabled = !canSend;
  send.disabled = waiting || (!number && !canSend && choices.length !== 1);
  const replies = choices.length ? choices.map((text, index) => {
    const reply = button(text, "phrase", () => replyToStory(index));
    reply.disabled = waiting;
    return reply;
  }) : [phrase];
  if (choices.length < 2) replies.push(send);
  if (request && !waiting && (sceneNumber || choices.length)) {
    replies.push(button(request.userText, "phrase composer-support", () => {
      if (revision === composerRevision) sendSupportRequest();
    }));
  }
  $("composer").replaceChildren(...replies);
}

function sendMessage() {
  if (state.replyAt !== null || state.nextPhraseAt !== null) return;
  const entry = chatScript()[state.chatStep];
  if (!entry) { sendSupportRequest(); return; }
  const sendsNumber = entry.action === "sendNumber";
  if (sendsNumber && (state.numberSent || state.activeTab !== "chat")) return;
  startReply(sendsNumber);
}

function sendSupportRequest() {
  if (state.support.pending || state.replyAt !== null || state.nextPhraseAt !== null) return;
  const request = supportRequest();
  if (!request) return;
  if (request.recoveryHint) state.recoveryHintUsed = true;
  if (request.welcomeHint) state.welcomeHintUsed = true;
  if (request.coins > 0 && state.global.current === 1) state.support.requestedAtZero = true;
  state.support.pending = { ...request, chatStep: state.chatStep };
  startReply();
}

function startReply(sendsNumber = false) {
  state.replyAt = Date.now() + supportReplyDelay();
  if (sendsNumber) state.numberSent = true;
  if (!save() && sendsNumber) {
    state.replyAt = null;
    state.numberSent = false;
    return;
  }
  renderChat(true);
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
  if (!$("chat").hidden) {
    const log = $("chat-log");
    log.scrollTop = log.scrollHeight;
  }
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
  if (state.global.current > 1) {
    if (state.balance >= minimumCost(state.support.game) || activeRoundGame(state)) return null;
    const coins = CONFIG.economy.LEVEL_SUPPORT_COINS;
    const botReplies = state.global.current === 2 && state.recoveryReplies === 0
      ? FIRST_RETURNING_PLAYER_GRANT : [pick(LEVEL_GRANTS)];
    return { coins, userText: "У меня закончились монеты.", botReplies };
  }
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
  if (state.support.requestedAtZero) return null;
  const coins = state.recoverySupport || state.recoveryCards.length >= CONFIG.cards.LIMIT ? CONFIG.cards.RECOVERY_COINS : CONFIG.economy.SUPPORT_COINS;
  const grant = SUPPORT_GRANTS[state.recoveryReplies % SUPPORT_GRANTS.length];
  const botReply = grant + (/[.!?]$/.test(grant) ? " " : ". ") + `Начислено ${coins} монет.`;
  return { coins, recovery: true, userText: CHAT_TEXT.MORE_COINS, botReply };
}

function cancelReply() {
  clearTimeout(replyTimeout);
}

function initChat() {
  if (globalThis.visualViewport) {
    visualViewport.addEventListener("resize", resizeChatViewport);
    resizeChatViewport();
  }
  initChatEvents(renderChat);
}

export { renderChat, closeChat, renderSupportShortcut, initChat, scheduleReply, cancelReply };
