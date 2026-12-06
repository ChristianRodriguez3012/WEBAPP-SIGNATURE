export const analysisSampleRate = 11025;
export const minimumMusicSeconds = 6;
export const browserMusicLimits = { mib: 48, seconds: 240 };

export const notes = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"] as const;
const camelot = {
  major: [8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1],
  minor: [5, 12, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10],
};
const profiles = {
  major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  minor: [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
};

export type MusicalKey = { root: number; mode: keyof typeof profiles };
type Stability = "clara" | "orientativa";
export type MusicAnalysis = {
  tempo: { bpm: number; stability: Stability; alternateBpm?: number } | null;
  key: (MusicalKey & { stability: Stability }) | null;
  alternateKey: MusicalKey | null;
  chroma: number[];
  secondsAnalyzed: number;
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

function sampleRegions(samples: Float32Array): Float32Array[] {
  const window = analysisSampleRate * 36;
  if (samples.length <= window * 3) return [samples];
  const middle = Math.floor((samples.length - window) / 2);
  return [samples.subarray(0, window), samples.subarray(middle, middle + window), samples.subarray(-window)];
}

type Pulse = { values: Float64Array; attacks: number };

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
      flux += weights[band] * rise / width;
      averageLevel += weights[band] * level / width;
    }
    if (i > 1) {
      envelope[i] = flux;
      peak = Math.max(peak, flux);
    }
  }
  averageLevel /= envelope.length;
  // A steady tone can produce small, periodic FFT ripples without any audible attacks.
  if (peak < 0.015 * averageLevel) return { values: envelope, attacks: 0 };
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
  return { values: envelope.map(value => Math.max(0, value - gate)), attacks };
}

function detectTempo(regions: Float32Array[]): MusicAnalysis["tempo"] {
  const hop = 128;
  const rate = analysisSampleRate / hop;
  const spectrum = new Spectrum(1024);
  const pulses = regions.map(region => onsetEnvelope(region, spectrum, hop)).filter(pulse => pulse.attacks >= 5);
  if (!pulses.length) return null;

  // Keep each segment separate to avoid creating false beats across discontinuities.
  const shortLag = Math.ceil(rate * 60 / 215);
  const longLag = Math.ceil(rate * 60 / 48);
  const correlations = new Float64Array(longLag * 3 + 1);
  for (let lag = shortLag - 1; lag < correlations.length; lag++) {
    let sum = 0;
    for (const { values } of pulses) {
      let ab = 0, aa = 0, bb = 0;
      for (let i = 0; i + lag < values.length; i++) {
        const a = values[i], b = values[i + lag];
        ab += a * b;
        aa += a * a;
        bb += b * b;
      }
      if (aa && bb) sum += ab / Math.sqrt(aa * bb);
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
  if (bestLag) {
    // Alternating kick and snare often make a two-beat period stronger than the beat itself.
    // Prefer the faster reading only when the shorter period has its own clear evidence.
    const half = Math.round(bestLag / 2);
    if (rate * 60 / half <= 176 && rate * 60 / bestLag < 88 && half >= shortLag) {
      let faster = half;
      for (let lag = half - 1; lag <= half + 1; lag++) {
        if (correlations[lag] > correlations[faster]) faster = lag;
      }
      if (correlations[faster] >= Math.max(0.25, correlations[bestLag] * 0.58)) bestLag = faster;
    }
  }
  const center = correlations[bestLag];
  if (!bestLag || center < 0.15 ||
      center - Math.max(correlations[bestLag - 5] || 0, correlations[bestLag + 5] || 0) < 0.055) return null;

  function refine(lag: number) {
    const left = correlations[lag - 1], middle = correlations[lag], right = correlations[lag + 1];
    const curve = left - 2 * middle + right;
    const offset = curve < 0 ? 0.5 * (left - right) / curve : 0;
    return Math.round(600 * rate / (lag + offset)) / 10;
  }

  // A competing 3:2 pulse needs its own onset peak and a repeat at twice its period.
  let alternative = 0;
  let alternativeStrength = 0;
  for (const ratio of [2 / 3, 3 / 2]) {
    const expected = Math.round(bestLag * ratio);
    for (let lag = Math.max(shortLag, expected - 2); lag <= Math.min(longLag, expected + 2); lag++) {
      const strength = correlations[lag];
      if (strength < Math.max(0.18, center * 0.6, correlations[lag - 1], correlations[lag + 1])) continue;
      if (Math.max(correlations[lag * 2 - 1], correlations[lag * 2], correlations[lag * 2 + 1]) < 0.18) continue;
      if (strength > alternativeStrength) { alternative = lag; alternativeStrength = strength; }
    }
  }
  return {
    bpm: refine(bestLag),
    stability: center >= 0.4 && !alternative ? "clara" : "orientativa",
    ...(alternative && { alternateBpm: refine(alternative) }),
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

function detectKey(regions: Float32Array[]): Pick<MusicAnalysis, "key" | "alternateKey" | "chroma"> {
  const size = 4096;
  const spectrum = new Spectrum(size);
  const chroma = Array<number>(12).fill(0);
  const bass = Array<number>(12).fill(0);
  const binHz = analysisSampleRate / size;
  const low = Math.ceil(52 / binHz);
  const high = Math.floor(2100 / binHz);
  let tonalFrames = 0;
  let totalFrames = 0;

  for (const region of regions) {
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
      tonalFrames++;
      for (let pitch = 0; pitch < 12; pitch++) {
        chroma[pitch] += frame[pitch] / frameSum;
        if (bassSum) bass[pitch] += lower[pitch] / bassSum;
      }
    }
  }

  const maximum = Math.max(...chroma);
  if (tonalFrames < Math.max(8, totalFrames * 0.18) || !maximum) return { key: null, alternateKey: null, chroma: [] };
  const normalized = chroma.map(value => Math.round(value / maximum * 100) / 100);
  const bassPeak = Math.max(...bass) || 1;
  const candidates = (["major", "minor"] as const).flatMap(mode => notes.map((_, root) => ({
    root, mode, score: correlation(chroma, profiles[mode], root) + 0.24 * bass[root] / bassPeak,
  }))).sort((a, b) => b.score - a.score);
  const [best, second] = candidates;
  if (best.score < 0.53 || chroma.filter(value => value >= maximum * 0.12).length < 3) {
    return { key: null, alternateKey: null, chroma: normalized };
  }
  const gap = best.score - second.score;
  return {
    key: { root: best.root, mode: best.mode, stability: gap >= 0.11 ? "clara" : "orientativa" },
    alternateKey: gap < 0.16 ? { root: second.root, mode: second.mode } : null,
    chroma: normalized,
  };
}

export function analyzeMusic(samples: Float32Array): MusicAnalysis {
  if (samples.length < analysisSampleRate * minimumMusicSeconds) {
    throw new Error("Selecciona al menos seis segundos de música.");
  }
  const regions = sampleRegions(samples);
  const secondsAnalyzed = Math.round(regions.reduce((sum, region) => sum + region.length, 0) / analysisSampleRate);
  return { tempo: detectTempo(regions), ...detectKey(regions), secondsAnalyzed };
}
