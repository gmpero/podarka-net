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
  let tempoChange;
  let tempoTimer;

  track.loop = true;
  track.preload = "none";
  track.preservesPitch = true;
  function theme(atLevel = level) {
    const { ZONES, TRACKS } = CONFIG.music;
    const original = TRACKS[ZONES[zone]];
    if (!original) return undefined;
    const frozen = atLevel === 2 && original.level2File && !unavailable.has(original.level2File);
    const file = frozen ? original.level2File : original.file;
    if (unavailable.has(file)) return undefined;
    const positionFile = original.level2Rate ? original.file : file;
    // The intro has its own playback position even when the cabinet uses the same recording.
    const prefix = zone === "intro" ? "intro:" : "";
    return {
      file,
      key: prefix + file,
      positionKey: prefix + positionFile,
      positionRate: frozen ? original.level2Rate ?? 1 : 1,
      rate: atLevel === 2 && !original.level2File ? original.level2Rate ?? 1 : 1,
      volume: original.volume * CONFIG.music.MASTER_VOLUME,
      loop: original.loop
    };
  }

  function updateTempo() {
    clearTimeout(tempoTimer);
    const next = theme();
    if (!next || next.key !== current?.key) return;
    if (!tempoChange) {
      track.playbackRate = next.rate;
      return;
    }
    const fraction = Math.min(1, (performance.now() - tempoChange.started) / tempoChange.duration);
    track.playbackRate = tempoChange.from + (next.rate - tempoChange.from) * fraction;
    if (fraction === 1) tempoChange = undefined;
    else if (running) tempoTimer = setTimeout(updateTempo, 16);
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
      if (pendingPlay === request && running && wanted && wanted.key === current?.key && !fade?.done) {
        fadeTo(wanted.volume, CONFIG.music.FADE_IN_MS);
      }
    }, () => {}).finally(() => {
      if (pendingPlay === request) pendingPlay = undefined;
    });
  }

  function changeTrack(next) {
    stopFade();
    if (current && track.loop && !unavailable.has(current.file) && resumeAt === undefined) {
      positions.set(current.positionKey, track.currentTime * current.positionRate);
    }
    track.pause();
    pendingPlay = undefined;
    current = next;
    const position = next && positions.get(next.positionKey);
    resumeAt = position === undefined ? undefined : position / next.positionRate;
    setVolume(0);
    if (!next) {
      updateTempo();
      return;
    }
    track.loop = next.loop !== false;
    track.src = next.file;
    track.preload = "auto";
    updateTempo();
    startPlayback();
  }

  function sync() {
    if (!running || fade?.done || transitionTimer !== undefined) return;
    const next = theme();
    if (next?.key !== current?.key) changeTrack(next);
    else if (next) {
      updateTempo();
      if (track.paused) startPlayback();
      else if (!pendingPlay && fade?.target !== next.volume) fadeTo(next.volume, CONFIG.music.FADE_IN_MS);
    }
  }

  function switchTheme() {
    cancelTransition();
    const next = theme();
    if (next?.key === current?.key && current) {
      sync();
      return;
    }
    const delay = next?.positionKey !== current?.positionKey && transition?.play();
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
    unavailable.add(current.file);
    cancelTransition();
    changeTrack();
    sync();
  };

  return {
    select(nextZone, nextLevel = 1, timing) {
      if (zone === nextZone && level === nextLevel && !timing) return;
      const previous = theme();
      zone = nextZone;
      level = nextLevel;
      const next = theme();
      const from = timing && next && (current?.key === next.key ? track.playbackRate : theme(timing.fromLevel)?.rate);
      tempoChange = timing?.duration > 0 && Number.isFinite(from) && from !== next.rate
        ? { from, duration: timing.duration, started: performance.now() }
        : undefined;
      if (running && previous?.key !== next?.key) switchTheme();
      else updateTempo();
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
      clearTimeout(tempoTimer);
      cancelTransition();
      track.pause();
      setVolume(0);
    }
  };
}
