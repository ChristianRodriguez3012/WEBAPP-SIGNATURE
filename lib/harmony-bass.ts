export const bassRate = 11025;
export const bassBars = 8;

export type BassNote = { midi: number; step: number; length: number; confidence: number };

type Pitch = { midi: number; confidence: number };

function estimatePitch(samples: Float32Array, center: number, floor: number): Pitch | null {
  const start = Math.max(0, center - 525);
  const size = 720;
  const shortest = Math.floor(bassRate / 230);
  const longest = Math.ceil(bassRate / 32);
  if (start + size + longest >= samples.length) return null;
  let energy = 0;
  for (let i = 0; i < size; i++) energy += samples[start + i] ** 2;
  if (Math.sqrt(energy / size) < floor) return null;

  const scores = new Float32Array(longest + 1);
  let sum = 0;
  for (let lag = 1; lag <= longest; lag++) {
    let difference = 0;
    for (let i = 0; i < size; i++) {
      const delta = samples[start + i] - samples[start + i + lag];
      difference += delta * delta;
    }
    sum += difference;
    scores[lag] = sum ? difference * lag / sum : 1;
  }
  let chosen = 0;
  for (let lag = shortest; lag < longest; lag++) {
    if (scores[lag] <= scores[lag - 1] && scores[lag] < scores[lag + 1] && scores[lag] < 0.25) {
      chosen = lag;
      break;
    }
  }
  if (!chosen) return null;
  const left = scores[chosen - 1], middle = scores[chosen], right = scores[chosen + 1];
  const curve = left - 2 * middle + right;
  const period = chosen + (curve > 0 ? 0.5 * (left - right) / curve : 0);
  const pitch = 69 + 12 * Math.log2(bassRate / period / 440);
  const midi = Math.round(pitch);
  if (Math.abs(midi - pitch) > 0.46) return null;
  return { midi, confidence: 1 - middle };
}

export function detectBass(samples: Float32Array, marks: number[], meter: number): BassNote[] {
  const filtered = new Float32Array(samples.length);
  const low = 1 - Math.exp(-2 * Math.PI * 280 / bassRate);
  const high = 1 - Math.exp(-2 * Math.PI * 24 / bassRate);
  let highState = 0, lowState = 0, second = 0, peak = 0;
  for (let i = 0; i < samples.length; i++) {
    highState += high * (samples[i] - highState);
    lowState += low * (samples[i] - highState - lowState);
    second += low * (lowState - second);
    filtered[i] = second;
    peak = Math.max(peak, Math.abs(second));
  }

  const stepsPerBar = meter * 4;
  const pitches: (Pitch | null)[] = [];
  for (let bar = 0; bar + 1 < marks.length; bar++) {
    const step = (marks[bar + 1] - marks[bar]) / stepsPerBar;
    for (let cell = 0; cell < stepsPerBar; cell++) {
      const center = Math.round((marks[bar] + (cell + 0.5) * step) * bassRate);
      pitches.push(estimatePitch(filtered, center, Math.max(0.003, peak * 0.035)));
    }
  }

  // A lone, weak variant between two matching cells is usually a transition or a harmonic.
  const cleaned = pitches.map((pitch, index) => {
    const before = pitches[index - 1];
    const after = pitches[index + 1];
    return pitch && pitch.confidence < 0.9 && before && after?.midi === before.midi ? before : pitch;
  });

  const notes: BassNote[] = [];
  for (const [step, pitch] of cleaned.entries()) {
    if (!pitch) continue;
    const last = notes[notes.length - 1];
    if (last?.midi === pitch.midi && last.step + last.length === step) {
      last.confidence = (last.confidence * last.length + pitch.confidence) / (last.length + 1);
      last.length++;
    } else notes.push({ ...pitch, step, length: 1 });
  }
  return notes;
}

export function bassLabel(midi: number) {
  return ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][midi % 12] + (Math.floor(midi / 12) - 1);
}
