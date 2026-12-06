export type Waveform = { peaks: number[]; step: number };

export type BeatGridInput = {
  file: File; marks: number[]; bpm: number; meter: number; duration: number; waveform: Waveform;
};

export function beatIndexAt(beats: number[], time: number) {
  let low = 0;
  let high = beats.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (beats[mid] < time) low = mid + 1;
    else high = mid;
  }
  return low;
}

export function followBeatGrid(waveform: Waveform, bpm: number, start: number, duration: number) {
  const { peaks, step } = waveform;
  const onsetTimes: number[] = [];
  const strengths: number[] = [];
  for (let i = 2; i + 1 < peaks.length; i++) {
    const rise = peaks[i] - Math.min(peaks[i - 1], peaks[i - 2]);
    if (rise >= 12 && peaks[i + 1] - peaks[i] < rise) {
      onsetTimes.push(i * step);
      strengths.push(rise);
    }
  }
  if (!onsetTimes.length) return [];

  const nominal = 60 / bpm;
  const beats = [start];
  let period = nominal;
  let lastMatched: number | undefined;
  let misses = 0;
  let matches = 0;

  function peakNear(time: number, tolerance: number) {
    let best: number | undefined;
    let score = 0;
    for (let i = beatIndexAt(onsetTimes, time - tolerance); onsetTimes[i] <= time + tolerance; i++) {
      const weight = strengths[i] * (1 - 0.6 * Math.abs(onsetTimes[i] - time) / tolerance);
      if (weight > score) { best = onsetTimes[i]; score = weight; }
    }
    return best;
  }

  while (true) {
    const previous = beats[beats.length - 1];
    const expected = previous + period;
    if (expected >= duration) break;
    let match = peakNear(expected, Math.max(0.045, period * 0.18));
    if (match == null && misses >= 1) {
      // A wider phase reset needs a second nearby onset one beat later.
      const candidate = peakNear(expected, period * 0.46);
      if (candidate != null && peakNear(candidate + period, period * 0.12) != null) match = candidate;
    }
    if (match != null) {
      if (!misses && lastMatched != null) {
        const measured = match - lastMatched;
        if (measured > nominal * 0.74 && measured < nominal * 1.26) period = 0.8 * period + 0.2 * measured;
      }
      lastMatched = match;
      matches++;
      misses = 0;
    } else misses++;
    const next = match == null ? expected : expected + 0.75 * (match - expected);
    if (next >= duration) break;
    beats.push(next);
  }
  return matches >= Math.max(4, (beats.length - 1) * 0.22) ? beats : [];
}

export function gridTags(beats: number[], meter: number) {
  return beats.flatMap((seconds, index) => index % meter === 0 ? [{
    bar: index / meter + 1,
    seconds,
    bpm: beats[index + meter] ? 60 * meter / (beats[index + meter] - seconds) :
      beats[index + 1] ? 60 / (beats[index + 1] - seconds) : null,
  }] : []);
}

export function monitorGridTempo(beats: number[], position: number, meter: number) {
  const beat = beatIndexAt(beats, position + 0.000001) - 1;
  if (beat < 1) return null;
  const from = Math.max(0, beat - meter);
  return {
    local: 60 * (beat - from) / (beats[beat] - beats[from]),
    average: 60 * beat / (beats[beat] - beats[0]),
  };
}
