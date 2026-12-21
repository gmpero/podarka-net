import { CONFIG } from "../game.config.js";
import { $ } from "./dom.js";
import { state } from "./state.js";
import { prepareGameSound, unlockGameSounds, gameSoundPlaying, playBufferedGameSound, stopGameSound, connectMusicGain } from "./game-sounds.js";
import { createMusicPlayer } from "./music.js";

const soundStorageKey = CONFIG.storage.SOUND_KEY;
let musicEnabled = true;
let effectsEnabled = true;
try {
  const fallback = localStorage.getItem(soundStorageKey) ?? "on";
  musicEnabled = (localStorage.getItem(`${soundStorageKey}:music`) ?? fallback) !== "off";
  effectsEnabled = (localStorage.getItem(`${soundStorageKey}:effects`) ?? fallback) !== "off";
} catch {
  // Sound can still be switched off for the current session.
}

const musicTrack = new Audio();
const creditsTrack = new Audio();
creditsTrack.preload = "auto";
creditsTrack.loop = false;
let creditsAudioUrl;
let creditsAudioDownload;

export function prepareCreditsAudio() {
  creditsAudioDownload ??= fetch(CONFIG.music.TRACKS.credits.file)
    .then(response => {
      if (!response.ok) throw new Error("Credits audio download failed");
      return response.blob();
    })
    .then(blob => {
      creditsAudioUrl = URL.createObjectURL(blob);
      if (!creditsTrack.src) restoreCreditsAudio();
    })
    .catch(() => { creditsAudioDownload = undefined; });
  return creditsAudioDownload;
}

export function restoreCreditsAudio() {
  creditsTrack.src = creditsAudioUrl ?? CONFIG.music.TRACKS.credits.file;
}

export function playCreditsAudio(seconds) {
  if (!musicEnabled) return false;
  if (!creditsTrack.src) restoreCreditsAudio();
  // Reuse the paused media position when continuing in the same session.
  if (creditsTrack.ended || Math.abs(creditsTrack.currentTime - seconds) > .001) {
    creditsTrack.currentTime = seconds;
  }
  return creditsTrack.play();
}

export { creditsTrack };

const transitionSound = new Audio("assets/audio/effects/screen-transition.wav");
transitionSound.volume = 0.05;
const music = createMusicPlayer(musicTrack, {
  play() {
    if (!effectsEnabled || document.hidden) return 0;
    playGameTrack(transitionSound);
    return CONFIG.music.TRANSITION_MS;
  },
  stop() { stopGameSound(transitionSound); }
});
const wheelSound = new Audio("assets/audio/effects/wheel-spin.wav");
wheelSound.volume = 1;
const slotSound = new Audio("assets/audio/effects/slot-spin.wav");
slotSound.volume = CONFIG.audio.SLOT_VOLUME;
const scratchSound = new Audio("assets/audio/effects/scratch-foil.wav");
scratchSound.volume = CONFIG.audio.SCRATCH_VOLUME;
const giftSound = new Audio("assets/audio/effects/gift-open.wav");
giftSound.volume = CONFIG.audio.GIFT_VOLUME;
const extraEffects = Object.fromEntries(["jackpot", "coin", "hit", "armored-hit", "valera-break", "achievement", "message", "valera-ad", "robot-bomb"].map(name => {
  const track = new Audio("assets/audio/effects/effect-" + name + ".wav");
  track.preload = "auto";
  track.volume = name === "valera-ad" ? CONFIG.valeraAds.SOUND_VOLUME : CONFIG.audio.VICTORY_VOLUME;
  return [name, track];
}));
const effectTracks = [transitionSound, wheelSound, slotSound, scratchSound, giftSound, ...Object.values(extraEffects)];
prepareGameSound(transitionSound);
prepareGameSound(wheelSound);
prepareGameSound(slotSound);
prepareGameSound(scratchSound);
prepareGameSound(giftSound);
prepareGameSound(extraEffects.coin);
prepareGameSound(extraEffects.jackpot);
prepareGameSound(extraEffects["valera-break"]);
prepareGameSound(extraEffects["armored-hit"]);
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

export function stopScratchSound() {
  stopGameSound(scratchSound);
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

export function syncMusicZone(zone, level = state.global.current) {
  if (zone === "credits") music.pause();
  music.select(zone === "credits" ? "credits-silent" : zone, level);
}

function startAudio() {
  if (document.hidden) return;
  unlockGameSounds();
  if (musicEnabled) music.resume(connectMusicGain(musicTrack));
  playWheelSound();
  playSlotSound();
}

function syncAudioVisibility() {
  if (document.hidden) {
    music.pause();
    creditsTrack.pause();
    for (const track of effectTracks) stopGameSound(track);
  } else {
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
  if (!musicEnabled) creditsTrack.pause();
  if (!effectsEnabled) {
    for (const track of effectTracks) stopGameSound(track);
  }
  startAudio();
}

function initAudio() {
  renderSoundToggle();
  if (musicEnabled && !document.hidden) music.resume();
  globalThis.addEventListener?.("pageshow", syncAudioVisibility);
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
