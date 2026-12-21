// Буферы запускаются из уже разблокированного аудиоконтекста, включая отложенный джекпот.
let context;
const mediaGains = new WeakMap();
let output;
const sounds = new Map();

export function prepareGameSound(track, volume = track.volume) {
  track.volume = volume;
  track.preload = "auto";
  sounds.set(track, { path: track.src, volume, buffer: null, source: null });
}

export function unlockGameSounds() {
  const AudioContext = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!AudioContext) return;
  try {
    if (!context || context.state === "closed") {
      const newContext = new AudioContext();
      context = newContext;
      output = mixOutput(context);
      for (const sound of sounds.values()) {
        if (sound.buffer) continue;
        fetch(sound.path)
          .then(response => {
            if (!response.ok) throw new Error("Audio unavailable");
            return response.arrayBuffer();
          })
          .then(bytes => newContext.decodeAudioData(bytes))
          .then(buffer => { sound.buffer = buffer; })
          .catch(() => {});
      }
    }
    if (context.state !== "running") context.resume().catch(() => {});
  } catch {
    // В браузере без доступного аудиоконтекста остаётся обычное воспроизведение WAV.
  }
}

export function gameSoundPlaying(track) {
  return Boolean(sounds.get(track)?.source) || !track.paused;
}

// Линейный участок до 0.72, плавное ограничение суммы перед выходом.
function mixOutput(ctx) {
  if (!ctx.createWaveShaper) return ctx.destination;
  const limiter = ctx.createWaveShaper();
  limiter.curve = Float32Array.from({ length: 8193 }, (_, i) => {
    const x = i / 4096 - 1;
    return Math.abs(x) <= .72 ? x : Math.sign(x) * (.72 + .11 * Math.tanh((Math.abs(x) - .72) / .11));
  });
  limiter.oversample = "4x";
  limiter.connect(ctx.destination);
  return limiter;
}

export function connectMusicGain(track) {
  if (mediaGains.has(track)) return mediaGains.get(track);
  if (!context?.createMediaElementSource) return undefined;
  try {
    const gain = context.createGain();
    const source = context.createMediaElementSource(track);
    source.connect(gain);
    gain.connect(output);
    mediaGains.set(track, gain.gain);
    return gain.gain;
  } catch {
    return undefined;
  }
}

export function playBufferedGameSound(track, offset, rate) {
  const sound = sounds.get(track);
  if (!sound?.buffer || context.state !== "running") return false;
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = sound.buffer;
  source.playbackRate.value = rate;
  gain.gain.value = sound.volume;
  source.connect(gain);
  gain.connect(output);
  source.onended = () => {
    source.disconnect();
    gain.disconnect();
    if (sound.source === source) sound.source = null;
  };
  source.start(0, Math.min(offset, Math.max(0, sound.buffer.duration - .01)));
  sound.source = source;
  return true;
}

export function stopGameSound(track) {
  const sound = sounds.get(track);
  const source = sound?.source;
  if (source) {
    sound.source = null;
    source.stop();
  }
  track.pause();
}
