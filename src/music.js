import { CONFIG } from "../game.config.js";

export function createMusicPlayer(track) {
  const positions = new Map();
  const unavailable = new Set();
  let zone = "loading";
  let current;
  let running = false;
  let gain;
  let volume = 0;
  let fade;
  let timer;
  let pendingPlay;
  let resumeAt;

  track.loop = true;
  track.preload = "none";

  function theme() {
    const { ZONES, FALLBACK } = CONFIG.music;
    return [ZONES[zone], ZONES.games, FALLBACK].find(candidate => candidate && !unavailable.has(candidate.file));
  }

  function setVolume(value) {
    volume = value;
    if (gain) gain.value = value;
    else track.volume = value;
  }

  function stopFade() {
    clearTimeout(timer);
    fade = undefined;
  }

  function fadeTo(target, done) {
    stopFade();
    const duration = CONFIG.music.FADE_MS;
    if (!duration || volume === target) {
      setVolume(target);
      done?.();
      return;
    }
    const from = volume;
    const started = performance.now();
    fade = { target, done };
    const frame = () => {
      const progress = Math.min(1, (performance.now() - started) / duration);
      setVolume(from + (target - from) * progress);
      if (progress === 1) {
        stopFade();
        done?.();
      } else timer = setTimeout(frame, Math.max(1, Math.min(16, Math.ceil(duration * (1 - progress)))));
    };
    timer = setTimeout(frame, 16);
  }

  function startPlayback() {
    if (pendingPlay || !track.paused) return;
    const request = track.play();
    pendingPlay = request;
    request.then(() => {
      const wanted = theme();
      if (pendingPlay === request && running && wanted?.file === current && !fade?.done) fadeTo(wanted.volume);
    }, () => {}).finally(() => {
      if (pendingPlay === request) pendingPlay = undefined;
    });
  }

  function changeTrack(next) {
    stopFade();
    if (current && !unavailable.has(current) && resumeAt === undefined) positions.set(current, track.currentTime);
    track.pause();
    pendingPlay = undefined;
    if (!next) return;
    current = next.file;
    resumeAt = positions.get(current);
    setVolume(0);
    track.src = current;
    track.preload = "auto";
    startPlayback();
  }

  function sync() {
    if (!running) return;
    const next = theme();
    if (!next) changeTrack(next);
    else if (next.file === current) {
      if (track.paused) startPlayback();
      else if (!pendingPlay && (!fade || fade.target !== next.volume || fade.done)) fadeTo(next.volume);
    } else if (!track.paused && volume > 0) {
      if (!fade?.done) fadeTo(0, () => changeTrack(theme()));
    } else changeTrack(next);
  }

  track.onloadedmetadata = () => {
    const position = resumeAt;
    resumeAt = undefined;
    if (position > 0 && position < track.duration) track.currentTime = position;
  };
  track.onerror = () => {
    if (!current) return;
    unavailable.add(current);
    track.pause();
    stopFade();
    sync();
  };

  return {
    select(nextZone) {
      if (zone === nextZone) return;
      zone = nextZone;
      sync();
    },
    resume(volumeGain) {
      if (volumeGain && gain !== volumeGain) {
        gain = volumeGain;
        gain.value = volume;
        track.volume = 1;
      }
      running = true;
      sync();
    },
    pause() {
      running = false;
      pendingPlay = undefined;
      stopFade();
      track.pause();
    }
  };
}
