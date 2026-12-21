import { CONFIG } from "../game.config.js";

export function fallbackHeadroom() {
  return Math.max(1, ...Object.values(CONFIG.music.TRACKS).map(track => track.volume));
}

export function createMusicPlayer(track, transition) {
  const positions = new Map();
  const unavailable = new Set();
  let zone = "intro";
  let level = 1;
  let current;
  let running = false;
  let gain;
  let volume = 0;
  let fade;
  let timer;
  let pendingPlay;
  let transitionTimer;
  let resumeAt;

  track.loop = true;
  track.preload = "none";
  function theme() {
    const { ZONES, TRACKS } = CONFIG.music;
    const original = TRACKS[ZONES[zone]];
    const next = original && { ...original, volume: original.volume * CONFIG.music.MASTER_VOLUME };
    if (level === 2 && next?.level2File && !unavailable.has(next.level2File)) {
      return { file: next.level2File, volume: next.volume };
    }
    return next && !unavailable.has(next.file) ? next : undefined;
  }

  function cancelTransition() {
    stopFade();
    if (transitionTimer === undefined) return;
    clearTimeout(transitionTimer);
    transitionTimer = undefined;
    transition.stop();
  }

  function setVolume(value) {
    volume = value;
    if (gain) gain.value = value;
    else track.volume = value / fallbackHeadroom();
  }

  function stopFade() {
    clearTimeout(timer);
    fade = undefined;
  }

  function fadeTo(target, duration, done) {
    stopFade();
    if (!duration || volume === target) {
      setVolume(target);
      done?.();
      return;
    }
    const from = volume;
    const started = performance.now();
    fade = { target, done };
    const frame = () => {
      const elapsed = performance.now() - started;
      const progress = Math.min(1, elapsed / duration);
      const envelope = target > from ? progress ** 2 : progress;
      setVolume(from + (target - from) * envelope);
      if (progress === 1) {
        stopFade();
        done?.();
      } else timer = setTimeout(frame, Math.max(1, Math.min(16, Math.ceil(duration - elapsed))));
    };
    timer = setTimeout(frame, Math.min(16, duration));
  }

  function startPlayback() {
    if (pendingPlay || !track.paused || (!track.loop && track.ended)) return;
    setVolume(theme().volume * CONFIG.music.FADE_IN_START_FRACTION);
    const request = track.play();
    pendingPlay = request;
    request.then(() => {
      const wanted = theme();
      if (pendingPlay === request && running && wanted?.file === current && !fade?.done) fadeTo(wanted.volume, CONFIG.music.FADE_IN_MS);
    }, () => {}).finally(() => {
      if (pendingPlay === request) pendingPlay = undefined;
    });
  }

  function changeTrack(next) {
    stopFade();
    if (current && track.loop && !unavailable.has(current) && resumeAt === undefined) positions.set(current, track.currentTime);
    track.pause();
    pendingPlay = undefined;
    current = next?.file;
    resumeAt = positions.get(current);
    setVolume(0);
    if (!next) return;
    track.loop = next.loop !== false;
    track.src = current;
    track.preload = "auto";
    startPlayback();
  }

  function sync() {
    if (!running || fade?.done || transitionTimer !== undefined) return;
    const next = theme();
    if (next?.file !== current) changeTrack(next);
    else if (next && track.paused) startPlayback();
    else if (next && !pendingPlay && fade?.target !== next.volume) fadeTo(next.volume, CONFIG.music.FADE_IN_MS);
  }

  function switchTheme() {
    cancelTransition();
    if (theme()?.file === current && current) {
      sync();
      return;
    }
    const delay = transition?.play();
    if (delay) {
      transitionTimer = setTimeout(() => {
        transitionTimer = undefined;
        transition.stop();
        sync();
      }, delay);
    }
    const finish = () => {
      changeTrack();
      sync();
    };
    if (!track.paused) fadeTo(0, CONFIG.music.FADE_MS, finish);
    else finish();
  }

  track.onloadedmetadata = () => {
    const position = resumeAt;
    resumeAt = undefined;
    if (position > 0 && position < track.duration) track.currentTime = position;
  };
  track.onerror = () => {
    if (!current) return;
    unavailable.add(current);
    cancelTransition();
    changeTrack();
    sync();
  };

  return {
    select(nextZone, nextLevel = 1) {
      if (zone === nextZone && level === nextLevel) return;
      const previous = theme();
      zone = nextZone;
      level = nextLevel;
      if (running && previous?.file !== theme()?.file) switchTheme();
    },
    resume(volumeGain) {
      if (volumeGain && gain !== volumeGain) {
        gain = volumeGain;
        const wasPlaying = !track.paused && !fade?.done;
        if (wasPlaying) {
          stopFade();
          volume /= fallbackHeadroom();
        }
        gain.value = volume;
        track.volume = 1;
      }
      running = true;
      sync();
    },
    pause() {
      running = false;
      pendingPlay = undefined;
      cancelTransition();
      track.pause();
      setVolume(0);
    }
  };
}
