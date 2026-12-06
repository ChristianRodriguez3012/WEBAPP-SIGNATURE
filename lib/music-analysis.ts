export const analysisSampleRate = 11025;
export const minimumMusicSeconds = 6;
export const browserMusicLimits = { mib: 48, seconds: 600 };

export const notes = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"] as const;
const camelot = {
  major: [8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1],
  minor: [5, 12, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10],
};
const profiles = {
  major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  minor: [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
};

const temperley = {
  major: [5, 2, 3.5, 2, 4.5, 4, 2, 4.5, 2, 3.5, 1.5, 4],
  minor: [5, 2, 3.5, 4.5, 2, 4, 2, 4.5, 3.5, 2, 1.5, 4],
};

export type MusicalKey = { root: number; mode: keyof typeof profiles };
type Stability = "clara" | "orientativa";
export type MusicAnalysis = {
  tempo: { bpm: number; stability: Stability; alternateBpm?: number; varies?: boolean; evidence?: TempoEvidence[] } | null;
  key: (MusicalKey & { stability: Stability }) | null;
  alternateKey: MusicalKey | null;
  keyVaries?: boolean;
  keyMethods?: { name: string; candidates: MusicalKey[]; tied?: boolean }[];
  keyBass?: number;
  chroma: number[];
  secondsAnalyzed: number;
  audioStart?: number;
  waveform?: { peaks: number[]; step: number };
};

export function parseKeyTag(value: string): MusicalKey | null {
  const match = /^([A-G])([#♯b♭]?)\s*(minor|major|min|maj|menor|mayor|m)$/i.exec(value.trim());
  if (!match) return null;
  const natural = notes.indexOf(match[1].toUpperCase() as typeof notes[number]);
  const accidental = match[2] ? ("#♯".includes(match[2]) ? 1 : -1) : 0;
  return { root: (natural + accidental + 12) % 12, mode: /^(major|maj|mayor)$/i.test(match[3]) ? "major" : "minor" };
}

export function keyLabel(key: MusicalKey) {
  return notes[key.root] + (key.mode === "major" ? " mayor" : " menor");
}

export function keyTag(key: MusicalKey) {
  const root = notes[key.root].replace("♯", "#").replace("♭", "b");
  return root + " " + key.mode;
}

export function camelotLabel(key: MusicalKey) {
  return camelot[key.mode][key.root] + (key.mode === "major" ? "B" : "A");
}

/** Reusable windowed FFT. A transform reuses its buffers, including the power spectrum. */
class Spectrum {
  readonly power: Float32Array;
  private readonly real: Float64Array;
  private readonly imag: Float64Array;
  private readonly window: Float64Array;
  private readonly reversed: Uint32Array;
  private readonly cosine: Float64Array;
  private readonly sine: Float64Array;

  private readonly size: number;

  constructor(size: number) {
    this.size = size;
    this.power = new Float32Array(size / 2);
    this.real = new Float64Array(size);
    this.imag = new Float64Array(size);
    this.window = new Float64Array(size);
    this.reversed = new Uint32Array(size);
    this.cosine = new Float64Array(size / 2);
    this.sine = new Float64Array(size / 2);
    const bits = Math.log2(size);
    for (let sample = 0; sample < size; sample++) {
      this.window[sample] = 0.5 - 0.5 * Math.cos(2 * Math.PI * sample / (size - 1));
      this.reversed[sample] = sample ? (this.reversed[sample >> 1] >> 1) | ((sample & 1) << (bits - 1)) : 0;
    }
    for (let i = 0; i < size / 2; i++) {
      this.cosine[i] = Math.cos(-2 * Math.PI * i / size);
      this.sine[i] = Math.sin(-2 * Math.PI * i / size);
    }
  }

  transform(samples: Float32Array, offset: number) {
    const { real, imag, reversed, window, cosine, sine, size } = this;
    imag.fill(0);
    for (let i = 0; i < size; i++) real[reversed[i]] = samples[offset + i] * window[i];
    for (let length = 2; length <= size; length *= 2) {
      const half = length / 2;
      const stride = size / length;
      for (let start = 0; start < size; start += length) {
        for (let j = 0; j < half; j++) {
          const a = start + j;
          const b = a + half;
          const phase = j * stride;
          const r = real[b] * cosine[phase] - imag[b] * sine[phase];
          const i = real[b] * sine[phase] + imag[b] * cosine[phase];
          real[b] = real[a] - r;
          imag[b] = imag[a] - i;
          real[a] += r;
          imag[a] += i;
        }
      }
    }
    const scale = 1 / (size * size);
    for (let bin = 0; bin < this.power.length; bin++) {
      this.power[bin] = (real[bin] ** 2 + imag[bin] ** 2) * scale;
    }
    return this.power;
  }
}

// Detect sustained audio above the codec floor without moving the file's playback timeline.
function leadingSilence(samples: Float32Array) {
  const block = Math.round(analysisSampleRate * 0.01);
  const levels: number[] = [];
  let peak = 0;
  for (let start = 0; start + block <= samples.length; start += block) {
    let energy = 0;
    for (let i = start; i < start + block; i++) energy += samples[i] * samples[i];
    const rms = Math.sqrt(energy / block);
    levels.push(rms);
    peak = Math.max(peak, rms);
  }
  const threshold = Math.max(0.0005, peak * 0.018);
  const index = levels.findIndex((level, i) => level >= threshold &&
    (levels[i + 1] >= threshold || levels[i + 2] >= threshold));
  return index < 0 ? 0 : index * block;
}

function sampleRegions(samples: Float32Array): Float32Array[] {
  const window = analysisSampleRate * 36;
  if (samples.length <= window * 3) {
    const count = Math.ceil(samples.length / window);
    return Array.from({ length: count }, (_, index) => samples.subarray(
      Math.floor(samples.length * index / count), Math.floor(samples.length * (index + 1) / count),
    ));
  }
  const middle = Math.floor((samples.length - window) / 2);
  return [samples.subarray(0, window), samples.subarray(middle, middle + window), samples.subarray(-window)];
}

export const tempoWeights = { attacks: 0.58, drums: 0.17, bars: 0.10, segments: 0.15 } as const;

type TempoEvidence = {
  bpm: number; attacks: number; drums: number; bars: number; segments: number; score: number; offset?: number;
};

type Pulse = { values: Float64Array; kick: Float64Array; snare: Float64Array; attacks: number };

function onsetEnvelope(region: Float32Array, spectrum: Spectrum, hop: number): Pulse {
  let samplePeak = 0;
  for (const sample of region) samplePeak = Math.max(samplePeak, Math.abs(sample));
  // Keep spectral compression consistent after downmixing or changing playback gain.
  const compression = 100 / Math.max(samplePeak, 0.01);
  const size = spectrum.power.length * 2;
  const previous = new Float32Array(spectrum.power.length);
  const edges = [45, 170, 600, 2000, 5100].map(hz => Math.ceil(hz * size / analysisSampleRate));
  const weights = [1.8, 1.15, 1, 0.75];
  const envelope = new Float64Array(Math.floor((region.length - size) / hop) + 1);
  const kick = new Float64Array(envelope.length);
  const snare = new Float64Array(envelope.length);
  let peak = 0;
  let averageLevel = 0;
  for (let i = 0; i < envelope.length; i++) {
    const power = spectrum.transform(region, i * hop);
    let flux = 0;
    for (let band = 0; band < weights.length; band++) {
      let rise = 0;
      let level = 0;
      for (let bin = edges[band]; bin < edges[band + 1]; bin++) {
        const value = Math.log1p(compression * Math.sqrt(power[bin]));
        rise += Math.max(0, value - previous[bin]);
        level += value;
        previous[bin] = value;
      }
      const width = edges[band + 1] - edges[band];
      const bandFlux = rise / width;
      flux += weights[band] * bandFlux;
      if (i > 1 && band === 0) kick[i] = bandFlux;
      if (i > 1 && (band === 1 || band === 2)) snare[i] += bandFlux;
      averageLevel += weights[band] * level / width;
    }
    if (i > 1) {
      envelope[i] = flux;
      peak = Math.max(peak, flux);
    }
  }
  averageLevel /= envelope.length;
  // A steady tone can produce small, periodic FFT ripples without any audible attacks.
  if (peak < 0.015 * averageLevel) return { values: envelope, kick, snare, attacks: 0 };
  const mean = envelope.reduce((sum, value) => sum + value, 0) / envelope.length;
  let attacks = 0;
  let lastAttack = -100;
  const gate = Math.max(mean * 1.45, peak * 0.035);
  for (let i = 1; i < envelope.length - 1; i++) {
    if (envelope[i] > gate && envelope[i] >= envelope[i - 1] && envelope[i] >= envelope[i + 1] && i - lastAttack >= 9) {
      attacks++;
      lastAttack = i;
    }
  }
  function gateBand(values: Float64Array) {
    const threshold = 1.6 * values.reduce((sum, value) => sum + value, 0) / values.length;
    return values.map(value => Math.max(0, value - threshold));
  }
  return { values: envelope.map(value => Math.max(0, value - gate)), kick: gateBand(kick), snare: gateBand(snare), attacks };
}

// Phase concentration measures whether attacks align to a repeated grid regardless of its starting offset.
function gridProjection(values: Float64Array, period: number) {
  const step = 2 * Math.PI / period;
  const cos = Math.cos(step), sin = Math.sin(step);
  let phaseX = 1, phaseY = 0, x = 0, y = 0, total = 0;
  for (const value of values) {
    x += value * phaseX;
    y += value * phaseY;
    total += value;
    const nextX = phaseX * cos - phaseY * sin;
    phaseY = phaseY * cos + phaseX * sin;
    phaseX = nextX;
  }
  return {
    support: total > 0 ? Math.hypot(x, y) / total : 0,
    phase: ((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) * period,
  };
}

function detectTempo(regions: Float32Array[]): MusicAnalysis["tempo"] {
  const hop = 128;
  const rate = analysisSampleRate / hop;
  const spectrum = new Spectrum(1024);
  const envelopes = regions.map(region => onsetEnvelope(region, spectrum, hop));
  const pulses = envelopes.filter(pulse => pulse.attacks >= 5);
  if (!pulses.length) return null;

  // Keep each segment separate to avoid creating false beats across discontinuities.
  const shortLag = Math.ceil(rate * 60 / 215);
  const longLag = Math.ceil(rate * 60 / 48);
  const correlations = new Float64Array(longLag * 3 + 1);
  const localCorrelations = pulses.map(() => new Float64Array(correlations.length));
  for (let lag = shortLag - 1; lag < correlations.length; lag++) {
    let sum = 0;
    for (const [index, { values }] of pulses.entries()) {
      let ab = 0, aa = 0, bb = 0;
      for (let i = 0; i + lag < values.length; i++) {
        const a = values[i], b = values[i + lag];
        ab += a * b;
        aa += a * a;
        bb += b * b;
      }
      if (aa && bb) {
        const strength = ab / Math.sqrt(aa * bb);
        localCorrelations[index][lag] = strength;
        sum += strength;
      }
    }
    correlations[lag] = sum / pulses.length;
  }
  let bestLag = 0;
  let bestScore = 0;
  for (let lag = shortLag; lag <= longLag; lag++) {
    const strength = correlations[lag];
    if (strength < correlations[lag - 1] || strength < correlations[lag + 1]) continue;
    const bpm = rate * 60 / lag;
    const score = strength + 0.27 * correlations[2 * lag] + 0.11 * correlations[3 * lag]
      - 0.12 * Math.abs(Math.log2(bpm / 112));
    if (score > bestScore) { bestLag = lag; bestScore = score; }
  }
  // Alternating kick and snare often make a two-beat period stronger than the beat itself.
  function resolveHalfTime(lag: number, values: Float64Array) {
    const half = Math.round(lag / 2);
    if (half < shortLag || rate * 60 / half > 176 || rate * 60 / lag >= 88) return lag;
    let faster = half;
    for (let candidate = half - 1; candidate <= half + 1; candidate++) {
      if (values[candidate] > values[faster]) faster = candidate;
    }
    return values[faster] >= Math.max(0.25, values[lag] * 0.58) ? faster : lag;
  }
  if (bestLag) bestLag = resolveHalfTime(bestLag, correlations);
  const center = correlations[bestLag];
  if (!bestLag || center < 0.15 ||
      center - Math.max(correlations[bestLag - 5] || 0, correlations[bestLag + 5] || 0) < 0.055) return null;

  function refine(lag: number, curveValues = correlations) {
    const left = curveValues[lag - 1], middle = curveValues[lag], right = curveValues[lag + 1];
    const curve = left - 2 * middle + right;
    const offset = curve < 0 ? 0.5 * (left - right) / curve : 0;
    return Math.round(60000 * rate / (lag + offset)) / 1000;
  }

  // A competing 3:2 pulse needs its own onset peak and a repeat at twice its period.
  let alternative = 0;
  let alternativeStrength = 0;
  let alternativeCurve = correlations;
  for (const ratio of [2 / 3, 3 / 2]) {
    const expected = Math.round(bestLag * ratio);
    for (let lag = Math.max(shortLag, expected - 2); lag <= Math.min(longLag, expected + 2); lag++) {
      const strength = correlations[lag];
      if (strength < Math.max(0.18, center * 0.6, correlations[lag - 1], correlations[lag + 1])) continue;
      if (Math.max(correlations[lag * 2 - 1], correlations[lag * 2], correlations[lag * 2 + 1]) < 0.18) continue;
      if (strength > alternativeStrength) { alternative = lag; alternativeStrength = strength; }
    }
  }
  const consistentPulse = localCorrelations.every(segment =>
    Math.max(segment[bestLag - 1], segment[bestLag], segment[bestLag + 1]) >= 0.2);

  // If the shared pulse is absent from a section, look for a repeat confined to it.
  if (!consistentPulse && !alternative) {
    for (const segment of localCorrelations) {
      if (Math.max(segment[bestLag - 1], segment[bestLag], segment[bestLag + 1]) >= 0.2) continue;
      for (let lag = shortLag; lag <= longLag; lag++) {
        const ratio = bestLag / lag;
        if ([0.5, 1, 2].some(value => Math.abs(ratio / value - 1) < 0.04)) continue;
        const strength = segment[lag];
        if (strength < Math.max(0.3, segment[lag - 1], segment[lag + 1])) continue;
        if (Math.max(segment[2 * lag - 1], segment[2 * lag], segment[2 * lag + 1]) < 0.25) continue;
        const score = strength + 0.27 * segment[2 * lag] + 0.11 * segment[3 * lag]
          - 0.12 * Math.abs(Math.log2(rate * 60 / (112 * lag)));
        if (score > alternativeStrength) {
          alternative = lag;
          alternativeStrength = score;
          alternativeCurve = segment;
        }
      }
    }
  }
  function evidence(lag: number, curve = correlations): TempoEvidence {
    const bpm = refine(lag, curve);
    const period = rate * 60 / bpm;
    let drums = 0, bars = 0;
    for (const pulse of pulses) {
      const kick = gridProjection(pulse.kick, period).support;
      const snare = gridProjection(pulse.snare, period).support;
      drums += 0.6 * kick + 0.4 * snare;
      // A four-beat accent must beat its eight-beat alias. A straight click track adds no bar evidence.
      const bar = gridProjection(pulse.values, 4 * period).support;
      const longer = gridProjection(pulse.values, 8 * period).support;
      if (pulse.values.length >= 12 * period) bars += Math.max(0, bar - longer);
    }
    drums /= pulses.length;
    bars /= pulses.length;
    const attacks = Math.min(1, correlations[lag]);
    const segments = localCorrelations.filter(segment =>
      Math.max(segment[lag - 1], segment[lag], segment[lag + 1]) >= 0.2).length / pulses.length;
    const initial = envelopes[0];
    const beatPhase = gridProjection(initial.values, period);
    const barPhase = gridProjection(initial.values, period * 4);
    const useBar = bars > 0.035 && barPhase.support > 0.06;
    const grid = useBar ? barPhase : beatPhase;
    const gridPeriod = period * (useBar ? 4 : 1);
    // FFT frames are indexed by their start. Shift the phase to the frame center.
    const phase = ((grid.phase + spectrum.power.length / hop) % gridPeriod) / rate;
    const offset = initial.attacks >= 5 && grid.support >= 0.06
      ? gridPeriod / rate - phase < 0.075 ? 0 : phase : undefined;
    return { bpm, attacks, drums, bars, segments, offset,
      score: tempoWeights.attacks * attacks + tempoWeights.drums * drums + tempoWeights.bars * bars + tempoWeights.segments * segments };
  }
  const primary = evidence(bestLag);
  const other = alternative ? evidence(resolveHalfTime(alternative, alternativeCurve), alternativeCurve) : undefined;
  const options = [primary];
  if (other && Math.abs(other.bpm - primary.bpm) > 1) options.push(other);
  // Evaluate 3:2 candidates with a real onset peak, even when cross-band repetition alone rejected them.
  for (const ratio of [2 / 3, 3 / 2]) {
    const expected = Math.round(bestLag * ratio);
    const lags = [expected - 1, expected, expected + 1].filter(lag => lag >= shortLag && lag <= longLag);
    const lag = lags.sort((left, right) => correlations[right] - correlations[left])[0];
    if (!lag || correlations[lag] < 0.12 ||
        correlations[lag] < Math.max(correlations[lag - 1], correlations[lag + 1])) continue;
    const candidate = evidence(lag);
    if (candidate.drums < 0.25 || candidate.score < primary.score * 0.72 ||
        options.some(option => Math.abs(option.bpm - candidate.bpm) < 2)) continue;
    options.push(candidate);
  }
  options.sort((left, right) => right.score - left.score);
  const [winner, runnerUp] = options;
  return {
    bpm: winner.bpm,
    stability: winner.attacks >= 0.4 && !runnerUp && winner.segments === 1 ? "clara" : "orientativa",
    ...(runnerUp && { alternateBpm: runnerUp.bpm }),
    ...(winner.segments < 1 && { varies: true }),
    evidence: options,
  };
}

function correlation(vector: number[], profile: number[], root: number) {
  const mean = vector.reduce((sum, value) => sum + value, 0) / 12;
  const targetMean = profile.reduce((sum, value) => sum + value, 0) / 12;
  let xy = 0, xx = 0, yy = 0;
  for (let pitch = 0; pitch < 12; pitch++) {
    const x = vector[(pitch + root) % 12] - mean;
    const y = profile[pitch] - targetMean;
    xy += x * y; xx += x * x; yy += y * y;
  }
  return xx ? xy / Math.sqrt(xx * yy) : 0;
}

function scoreKeys(chroma: number[], bass?: number[], templates = profiles) {
  const bassPeak = bass ? Math.max(...bass) || 1 : 1;
  return (["major", "minor"] as const).flatMap(mode => notes.map((_, root) => ({
    root, mode, score: correlation(chroma, templates[mode], root) + 0.24 * (bass?.[root] ?? 0) / bassPeak,
  }))).sort((a, b) => b.score - a.score);
}

function detectKey(regions: Float32Array[]): Pick<MusicAnalysis, "key" | "alternateKey" | "chroma" | "keyVaries" | "keyMethods" | "keyBass"> {
  const size = 4096;
  const spectrum = new Spectrum(size);
  const chroma = Array<number>(12).fill(0);
  const bass = Array<number>(12).fill(0);
  const binHz = analysisSampleRate / size;
  const low = Math.ceil(52 / binHz);
  const high = Math.floor(2100 / binHz);
  let tonalFrames = 0;
  let totalFrames = 0;

  const regionalKeys: MusicalKey[] = [];
  for (const region of regions) {
    const regionalChroma = Array<number>(12).fill(0);
    const regionalBass = Array<number>(12).fill(0);
    let regionalFrames = 0;
    for (let offset = 0; offset + size <= region.length; offset += 2048) {
      const power = spectrum.transform(region, offset);
      let total = 0;
      let strongest = 0;
      for (let bin = low; bin <= high; bin++) {
        total += power[bin];
        strongest = Math.max(strongest, power[bin]);
      }
      totalFrames++;
      if (total < 0.00000012) continue;
      const frame = new Float64Array(12);
      const lower = new Float64Array(12);
      let peakEnergy = 0;
      let frameSum = 0;
      let bassSum = 0;
      for (let bin = low; bin <= high; bin++) {
        const value = power[bin];
        if (value < strongest * 0.013 || value <= power[bin - 1] || value < power[bin + 1]) continue;
        const left = Math.log(Math.max(power[bin - 1], 1e-20));
        const center = Math.log(value);
        const right = Math.log(Math.max(power[bin + 1], 1e-20));
        const correction = 0.5 * (left - right) / (left - 2 * center + right);
        const frequency = (bin + correction) * binHz;
        const midi = 69 + 12 * Math.log2(frequency / 440);
        const semitone = Math.round(midi);
        const distance = Math.abs(midi - semitone);
        if (distance > 0.41) continue;
        const pitch = (semitone + 120) % 12;
        const weight = value ** 0.58 * (1 - distance);
        frame[pitch] += weight;
        frameSum += weight;
        peakEnergy += value;
        if (frequency < 230) {
          lower[pitch] += weight;
          bassSum += weight;
        }
      }
      if (peakEnergy / total < 0.16 || frameSum === 0) continue;
      regionalFrames++;
      for (let pitch = 0; pitch < 12; pitch++) {
        regionalChroma[pitch] += frame[pitch] / frameSum;
        if (bassSum) regionalBass[pitch] += lower[pitch] / bassSum;
      }
    }
    tonalFrames += regionalFrames;
    for (let pitch = 0; pitch < 12; pitch++) {
      chroma[pitch] += regionalChroma[pitch];
      bass[pitch] += regionalBass[pitch];
    }
    const regionalPeak = Math.max(...regionalChroma);
    if (regionalFrames < 12 || regionalChroma.filter(value => value > regionalPeak * 0.12).length < 3) continue;
    const [first, runnerUp] = scoreKeys(regionalChroma, regionalBass);
    if (first.score >= 0.6 && first.score - runnerUp.score >= 0.09) {
      regionalKeys.push({ root: first.root, mode: first.mode });
    }
  }

  const maximum = Math.max(...chroma);
  if (tonalFrames < Math.max(8, totalFrames * 0.18) || !maximum) return { key: null, alternateKey: null, chroma: [] };
  const normalized = chroma.map(value => Math.round(value / maximum * 100) / 100);
  const baseline = scoreKeys(chroma, bass);
  if (baseline[0].score < 0.53 || chroma.filter(value => value >= maximum * 0.12).length < 3) {
    return { key: null, alternateKey: null, chroma: normalized };
  }
  const profileRanking = scoreKeys(chroma);
  const temperleyRanking = scoreKeys(chroma, undefined, temperley);
  const fragmentCounts = new Map<string, number>();
  for (const key of regionalKeys) {
    const tag = keyTag(key);
    fragmentCounts.set(tag, (fragmentCounts.get(tag) ?? 0) + 1);
  }
  const fragmentRanking = [...new Map(regionalKeys.map(key => [keyTag(key), key])).values()]
    .sort((left, right) => fragmentCounts.get(keyTag(right))! - fragmentCounts.get(keyTag(left))!);
  const regionalLeader = fragmentRanking[0];
  const regionalRunnerUp = fragmentRanking[1];
  const tiedFragments = regionalLeader && regionalRunnerUp &&
    fragmentCounts.get(keyTag(regionalLeader)) === fragmentCounts.get(keyTag(regionalRunnerUp));
  const keyMethods = [
    { name: "Perfil Krumhansl–Kessler", candidates: profileRanking.slice(0, 2).map(({ root, mode }) => ({ root, mode })) },
    { name: "Perfil Temperley", candidates: temperleyRanking.slice(0, 2).map(({ root, mode }) => ({ root, mode })) },
    { name: "Comparación por fragmentos", candidates: fragmentRanking, tied: Boolean(tiedFragments) },
  ];
  const temperleyScores = new Map(temperleyRanking.map(candidate => [keyTag(candidate), candidate.score]));
  // Two correlated profiles share the global evidence. Bass stays a tónica cue,
  // and consistent fragments add a capped bonus without overriding weak harmony.
  const [best, second] = baseline.map(candidate => {
    const tag = keyTag(candidate);
    const agreement = (fragmentCounts.get(tag) ?? 0) / (regionalKeys.length || 1);
    return { ...candidate, score: 0.85 * candidate.score + 0.15 * (temperleyScores.get(tag) ?? 0) + 0.07 * agreement };
  }).sort((left, right) => right.score - left.score);
  const bassPeak = Math.max(...bass);
  const keyBass = bassPeak > 0 ? bass.indexOf(bassPeak) : undefined;
  const gap = best.score - second.score;
  const keyVaries = fragmentCounts.size > 1;
  const profilesDisagree = keyTag(profileRanking[0]) !== keyTag(temperleyRanking[0]);
  const profileAlternative = profilesDisagree
    ? [profileRanking[0], temperleyRanking[0]].find(key => keyTag(key) !== keyTag(best))
    : undefined;
  const regionalAlternative = keyVaries ? regionalKeys.find(key => keyTag(key) !== keyTag(best)) : undefined;
  return {
    key: { root: best.root, mode: best.mode, stability: gap >= 0.11 && !keyVaries && !profilesDisagree ? "clara" : "orientativa" },
    alternateKey: regionalAlternative ?? (profileAlternative && { root: profileAlternative.root, mode: profileAlternative.mode }) ?? (gap < 0.16 ? { root: second.root, mode: second.mode } : null),
    keyVaries,
    keyMethods,
    keyBass,
    chroma: normalized,
  };
}

function waveformPeaks(samples: Float32Array) {
  const width = Math.round(analysisSampleRate / 48);
  const peaks: number[] = [];
  let maximum = 0;
  for (let start = 0; start < samples.length; start += width) {
    let peak = 0;
    for (let i = start; i < Math.min(start + width, samples.length); i++) peak = Math.max(peak, Math.abs(samples[i]));
    peaks.push(peak);
    maximum = Math.max(maximum, peak);
  }
  const scale = maximum > 0 ? 255 / maximum : 0;
  return { peaks: peaks.map(peak => Math.round(peak * scale)), step: width / analysisSampleRate };
}

export function analyzeMusic(samples: Float32Array): MusicAnalysis {
  if (samples.length < analysisSampleRate * minimumMusicSeconds) {
    throw new Error("Selecciona al menos seis segundos de música.");
  }
  const leading = Math.min(leadingSilence(samples), samples.length - analysisSampleRate * minimumMusicSeconds);
  const audioStart = leading / analysisSampleRate;
  const regions = sampleRegions(samples.subarray(leading));
  const secondsAnalyzed = Math.round(regions.reduce((sum, region) => sum + region.length, 0) / analysisSampleRate);
  const tempo = detectTempo(regions);
  for (const candidate of tempo?.evidence ?? []) {
    // Treat a phase just before the first audible attack as the same onset, not as a later bar.
    if (candidate.offset != null) candidate.offset += audioStart;
  }
  return { tempo, ...detectKey(regions), secondsAnalyzed, audioStart, waveform: waveformPeaks(samples) };
}
