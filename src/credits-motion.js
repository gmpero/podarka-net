// Монотонная кубическая интерполяция. На общей границе участков
// скорость одинакова с обеих сторон, на неподвижном участке равна нулю.
export function createTimeline(points) {
  const rates = points.slice(1).map(([time, y], i) =>
    (y - points[i][1]) / (time - points[i][0]));
  const speeds = points.map((_, i) => {
    if (!i) return rates[0];
    if (i === rates.length) return rates.at(-1);
    const left = rates[i - 1], right = rates[i];
    return left && right ? 2 * left * right / (left + right) : 0;
  });

  function position(time) {
    if (time <= 0) return 0;
    for (let i = 0; i < rates.length; i++) {
      const [end, bottom] = points[i + 1];
      if (time > end) continue;
      const [start, top] = points[i];
      if (time === end || top === bottom) return bottom;
      const span = end - start;
      const u = (time - start) / span;
      return top + (bottom - top) * u * u * (3 - 2 * u)
        + span * u * (1 - u) * ((1 - u) * speeds[i] - u * speeds[i + 1]);
    }
    return points.at(-1)[1];
  }

  function timeAt(top) {
    if (top <= 0) return 0;
    const i = points.findIndex(([, y]) => y >= top);
    if (i < 0) return points.at(-1)[0];
    // При ручном переходе на портал выбираем начало остановки.
    if (points[i][1] === top) return points[i][0];
    let low = points[i - 1][0], high = points[i][0];
    for (let step = 0; step < 24; step++) {
      const mid = (low + high) / 2;
      if (position(mid) < top) low = mid;
      else high = mid;
    }
    return (low + high) / 2;
  }
  return { position, timeAt };
}

// Кадры задают темп, музыка корректирует фазу. Скачок после перемотки
// применяем сразу. При остановке аудиочасов не убегаем вперёд.
export function playbackTime(previous, elapsed, audioTime) {
  if (audioTime == null) return previous + elapsed;
  const predicted = previous + elapsed;
  const drift = audioTime - predicted;
  if (!elapsed || Math.abs(drift) > .12) return audioTime;
  const corrected = predicted + drift * (1 - Math.exp(-elapsed / .25));
  return Math.max(previous, Math.min(corrected, audioTime + .05));
}
