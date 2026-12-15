import { CONFIG } from "../game.config.js";
import { $ } from "./dom.js";
import { state } from "./state.js";
import { prepareGameSound, unlockGameSounds, gameSoundPlaying, playBufferedGameSound, stopGameSound, connectMusicGain } from "./game-sounds.js";
import { createMusicPlayer } from "./music.js";

const soundStorageKey = `${CONFIG.storage.STORAGE_KEY}:sound`;
let musicEnabled = true;
let effectsEnabled = true;
let audioStarted = false;
try {
  const fallback = localStorage.getItem(soundStorageKey) ?? "on";
  musicEnabled = (localStorage.getItem(`${soundStorageKey}:music`) ?? fallback) !== "off";
  effectsEnabled = (localStorage.getItem(`${soundStorageKey}:effects`) ?? fallback) !== "off";
} catch {
  // Sound can still be switched off for the current session.
}

const musicTrack = new Audio();
const music = createMusicPlayer(musicTrack);
const wheelSound = new Audio("assets/audio/effects/wheel-spin.wav");
wheelSound.volume = 1;
const slotSound = new Audio("assets/audio/effects/slot-spin.wav");
slotSound.volume = CONFIG.audio.SLOT_VOLUME;
const scratchSound = new Audio("assets/audio/effects/scratch-foil.wav");
scratchSound.volume = CONFIG.audio.SCRATCH_VOLUME;
const giftSound = new Audio("assets/audio/effects/gift-open.wav");
giftSound.volume = CONFIG.audio.GIFT_VOLUME;
const extraEffects = Object.fromEntries(["jackpot", "coin", "hit", "valera-break", "achievement", "message", "valera-ad", "robot-bomb"].map(name => {
  const track = new Audio("assets/audio/effects/effect-" + name + ".wav");
  track.preload = "auto";
  track.volume = name === "valera-ad" ? CONFIG.valeraAds.SOUND_VOLUME : CONFIG.audio.VICTORY_VOLUME;
  return [name, track];
}));
const effectTracks = [wheelSound, slotSound, scratchSound, giftSound, ...Object.values(extraEffects)];
prepareGameSound(wheelSound);
prepareGameSound(slotSound);
prepareGameSound(scratchSound);
prepareGameSound(giftSound);
prepareGameSound(extraEffects.coin);
prepareGameSound(extraEffects.jackpot);
prepareGameSound(extraEffects["valera-break"]);
prepareGameSound(extraEffects["valera-ad"]);
prepareGameSound(extraEffects["robot-bomb"]);

export function playEffect(name) {
  if (!effectsEnabled) return;
  playGameTrack(extraEffects[name]);
}

export function stopEffect(name) {
  stopGameSound(extraEffects[name]);
}

export function playScratchSound() {
  if (!effectsEnabled || gameSoundPlaying(scratchSound)) return;
  playGameTrack(scratchSound);
}

export function playGiftSound() {
  if (!effectsEnabled) return;
  playGameTrack(giftSound);
}
const wheelSoundDuration = CONFIG.audio.WHEEL_RECORDING_SECONDS;

function playGameTrack(track, offset = 0, rate = 1) {
  if (document.hidden) return;
  stopGameSound(track);
  if (playBufferedGameSound(track, offset, rate)) return;
  track.playbackRate = rate;
  track.currentTime = offset;
  playAudio(track);
}

function playAudio(track) {
  if (document.hidden) return;
  // A browser may require a user gesture before granting audio playback.
  track.play().catch(() => {});
}

function playWheelSound() {
  const pending = state.pendingSpin;
  if (!effectsEnabled || !pending || gameSoundPlaying(wheelSound)) return;
  const remaining = pending.endAt - Date.now();
  if (remaining <= 0) return;
  const rate = wheelSoundDuration * 1000 / CONFIG.wheel.SPIN_DURATION_MS;
  playGameTrack(wheelSound, Math.max(0, wheelSoundDuration - remaining * rate / 1000), rate);
}

function playSlotSound() {
  const round = state.slot.round;
  if (!effectsEnabled || !round?.endAt || gameSoundPlaying(slotSound)) return;
  const remaining = round.endAt - Date.now();
  if (remaining <= 0) return;
  const duration = round.nearMiss ? CONFIG.slot.NEAR_MISS_MS : CONFIG.slot.SPIN_MS;
  const rate = CONFIG.audio.SLOT_RECORDING_SECONDS * 1000 / duration;
  playGameTrack(slotSound, Math.max(0, duration - remaining) * rate / 1000, rate);
}

export function syncMusicZone() {
  let zone = "loading";
  if ($("startup-loader").hidden) {
    const inClub = state.currentScreen === "cabinet" && state.agreement.accepted;
    if (!inClub) zone = "intro";
    else if ($("robot-check").open && state.activeTab === "scratch") zone = "robot";
    else {
      zone = state.gamesUnlocked ? state.activeTab : "chat";
      if (zone === "chat" && state.storyComplete) zone = "finale";
    }
  }
  music.select(zone);
}

function startAudio() {
  if (document.hidden) return;
  audioStarted = true;
  unlockGameSounds();
  syncMusicZone();
  if (musicEnabled) music.resume(connectMusicGain(musicTrack));
  playWheelSound();
  playSlotSound();
}

function syncAudioVisibility() {
  if (document.hidden) {
    music.pause();
    for (const track of effectTracks) stopGameSound(track);
  } else if (audioStarted) {
    startAudio();
  }
}

function renderSoundToggle() {
  $("sound-toggle").textContent = musicEnabled || effectsEnabled ? "🔊" : "🔇";
  $("music-enabled").checked = musicEnabled;
  $("effects-enabled").checked = effectsEnabled;
}

function updateSoundSettings() {
  musicEnabled = $("music-enabled").checked;
  effectsEnabled = $("effects-enabled").checked;
  try {
    localStorage.setItem(`${soundStorageKey}:music`, musicEnabled ? "on" : "off");
    localStorage.setItem(`${soundStorageKey}:effects`, effectsEnabled ? "on" : "off");
  } catch {
    // Keep the in-memory preference when storage is unavailable.
  }
  renderSoundToggle();
  if (!musicEnabled) music.pause();
  if (!effectsEnabled) {
    for (const track of effectTracks) stopGameSound(track);
  }
  startAudio();
}

function initAudio() {
  renderSoundToggle();
  document.addEventListener("pointerdown", unlockGameSounds, { capture: true });
  document.addEventListener("pointerup", startAudio, { capture: true });
  document.addEventListener("keydown", startAudio, { capture: true });
  document.addEventListener("visibilitychange", syncAudioVisibility);
  $("music-enabled").addEventListener("change", updateSoundSettings);
  $("effects-enabled").addEventListener("change", updateSoundSettings);
  $("sound-settings").addEventListener("keydown", event => {
    if (event.key === "Escape") {
      $("sound-settings").open = false;
      $("sound-toggle").focus();
    }
  });
  document.querySelector(".game").addEventListener("click", (event) => {
    if (!event.target.closest("#sound-settings")) {
      $("sound-settings").open = false;
      startAudio();
    }
  });
  $("captcha-input").addEventListener("keydown", startAudio);
}

function stopJackpotSound() {
  stopGameSound(extraEffects.jackpot);
}

export { initAudio, playAudio, playWheelSound, playSlotSound, stopGameSound, stopJackpotSound, effectsEnabled, wheelSound, slotSound };
