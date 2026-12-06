import assert from "node:assert/strict";
import { test } from "node:test";
import { analysisSampleRate, analyzeMusic, camelotLabel, keyTag, parseKeyTag } from "../lib/music-analysis.ts";
import { extractName } from "../lib/fields.ts";

const rate = analysisSampleRate;
const noteFrequency = note => 440 * 2 ** ((note - 69) / 12);

function loop(bpm, chords, seconds = 22) {
  const samples = new Float32Array(seconds * rate);
  const duration = 60 / bpm;
  let seed = 71593;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0xffffffff * 2 - 1;
  }
  for (let i = 0; i < samples.length; i++) {
    const time = i / rate;
    const beat = Math.floor(time / duration);
    const bar = Math.floor(beat / 4);
    const phase = time - beat * duration;
    const swell = Math.min(1, (time - bar * duration * 4) * 40 + 0.04);
    const hatPhase = phase % (duration / 2);
    let sample = beat % 2 === 0
      ? 0.36 * Math.sin(2 * Math.PI * (52 * phase + 1.8 * (1 - Math.exp(-phase * 45)))) * Math.exp(-phase * 23)
      : 0.37 * noise() * Math.exp(-phase * 62);
    sample += 0.12 * noise() * Math.exp(-hatPhase * 147);
    const chord = chords[bar % chords.length];
    for (const [index, note] of chord.entries()) {
      const angle = 2 * Math.PI * noteFrequency(note) * time;
      sample += swell * (Math.sin(angle) + 0.24 * Math.sin(2 * angle)) * (index === 0 ? 0.13 : 0.055);
    }
    samples[i] = sample;
  }
  return samples;
}

test("estimates the beat rate rather than the kick/snare pair rate", () => {
  const result = analyzeMusic(loop(140, [[45, 57, 60, 64], [41, 57, 60, 65], [38, 57, 62, 65], [40, 56, 59, 64]]));
  assert.ok(result.tempo && Math.abs(result.tempo.bpm - 140) < 1);
  assert.equal(keyTag(result.key), "A minor");
});

test("recognizes a major progression on a slower beat", () => {
  const result = analyzeMusic(loop(96, [[48, 60, 64, 67], [41, 57, 60, 65], [43, 55, 59, 62], [48, 55, 60, 64]]));
  assert.ok(result.tempo && Math.abs(result.tempo.bpm - 96) < 1);
  assert.equal(keyTag(result.key), "C major");
});

test("keeps the tempo and key after a quiet stereo downmix", () => {
  const samples = loop(96, [[48, 60, 64, 67], [41, 57, 60, 65], [43, 55, 59, 62], [48, 55, 60, 64]]);
  const result = analyzeMusic(samples.map(sample => Math.round(sample * 3276.7) / 32768));
  assert.ok(result.tempo && Math.abs(result.tempo.bpm - 96) < 1);
  assert.equal(keyTag(result.key), "C major");
});

test("does not assign a tempo to a steady note or a key to percussion", () => {
  const steady = Float32Array.from({ length: rate * 8 }, (_, i) => 0.45 * Math.sin(2 * Math.PI * 220 * i / rate));
  assert.equal(analyzeMusic(steady).tempo, null);
  const percussion = analyzeMusic(loop(96, [[]]));
  assert.ok(percussion.tempo && Math.abs(percussion.tempo.bpm - 96) < 1);
  assert.equal(percussion.key, null);
});

test("handles silence and refuses clips that are too short", () => {
  const silent = analyzeMusic(new Float32Array(rate * 8));
  assert.equal(silent.key, null);
  assert.equal(silent.tempo, null);
  assert.throws(() => analyzeMusic(new Float32Array(rate)), /seis segundos/);
});

test("normalizes a stated key without relying on the audio estimate", () => {
  assert.equal(keyTag(parseKeyTag("d minor")), "D minor");
  assert.equal(camelotLabel(parseKeyTag("D menor")), "7A");
  assert.equal(keyTag(parseKeyTag("Db maj")), "C# major");
  assert.equal(parseKeyTag("open"), null);
});

test("reports a competing 3:2 pulse when both rates repeat in the audio", () => {
  const samples = Float32Array.from({ length: rate * 22 }, (_, i) => {
    const time = i / rate;
    const primary = time % (60 / 72);
    const secondary = (time + 0.12) % (60 / 108);
    return Math.sin(primary * 320) * Math.exp(-primary * 65) +
      0.65 * Math.sin(secondary * 320) * Math.exp(-secondary * 65);
  });
  const { tempo } = analyzeMusic(samples);
  assert.ok(Math.abs(tempo.bpm - 72) < 1);
  assert.ok(Math.abs(tempo.alternateBpm - 108) < 1);
  assert.equal(tempo.stability, "orientativa");
});

test("extracts explicit BPM and key, including decimal tempo, from a beat filename", () => {
  const original = extractName("d minor open 108 bpm entolao.mp3");
  assert.equal(original.bpm, "108");
  assert.equal(keyTag(parseKeyTag(original.key)), "D minor");
  assert.equal(extractName("Pulso | BPM 107,9.wav").bpm, "107.9");
  assert.equal(extractName("Pulso_107.9bpm.wav").bpm, "107.9");
  assert.equal(extractName("Pulso 2026.wav").bpm, "");
  assert.equal(extractName("Pulso 808bpm.wav").bpm, "");
});

test("flags a clear tonal disagreement between sections of a track", () => {
  const first = loop(108, [[45, 57, 60, 64], [41, 57, 60, 65], [38, 57, 62, 65], [40, 56, 59, 64]]);
  const second = loop(108, [[54, 66, 70, 73], [47, 59, 63, 66], [49, 61, 65, 68], [54, 66, 70, 73]]);
  const samples = new Float32Array(first.length + second.length);
  samples.set(first);
  samples.set(second, first.length);
  const result = analyzeMusic(samples);
  assert.equal(result.secondsAnalyzed, 44);
  assert.equal(result.keyVaries, true);
  assert.equal(result.key.stability, "orientativa");
  assert.ok(result.alternateKey);
  assert.ok(Math.abs(result.tempo.bpm - 108) < 1);
});

test("downgrades a tempo that only repeats clearly in one section", () => {
  const first = loop(96, [[]]);
  const second = loop(136, [[]]);
  const samples = new Float32Array(first.length + second.length);
  samples.set(first);
  samples.set(second, first.length);
  const result = analyzeMusic(samples);
  assert.equal(result.tempo.stability, "orientativa");
  assert.equal(result.tempo.varies, true);
  const candidates = [result.tempo.bpm, result.tempo.alternateBpm];
  assert.ok([96, 136].every(expected => candidates.some(candidate => Math.abs(candidate - expected) < 1)), JSON.stringify(result.tempo));
});

test("exposes each tonal method separately from the combined verdict", () => {
  const result = analyzeMusic(loop(108, [[54, 66, 70, 73], [47, 59, 63, 66], [49, 61, 65, 68], [54, 66, 70, 73]]));
  assert.equal(keyTag(result.key), "F# major");
  assert.equal(result.keyMethods.length, 3);
  assert.ok(result.keyMethods.every(method => method.candidates.length));
  assert.ok(result.keyMethods.filter(method => keyTag(method.candidates[0]) === "F# major").length >= 2);
  assert.equal(result.keyBass, 6);
  assert.equal(analyzeMusic(new Float32Array(rate * 8)).keyMethods, undefined);
});

test("surfaces the other profile's winner when tonal profiles disagree", () => {
  const notes = [44, 51, 54, 58, 61, 66, 70, 71];
  const samples = Float32Array.from({ length: rate * 8 }, (_, i) =>
    notes.reduce((sum, note, index) =>
      sum + Math.sin(2 * Math.PI * noteFrequency(note) * i / rate) * (index ? 1 : 3.4) / 20, 0));
  const result = analyzeMusic(samples);
  assert.equal(keyTag(result.keyMethods[0].candidates[0]), "Ab minor");
  assert.equal(keyTag(result.keyMethods[1].candidates[0]), "F# major");
  assert.equal(keyTag(result.alternateKey), "F# major");
  assert.equal(result.key.stability, "orientativa");
});

test("weighs four-beat accents alongside a competing 92 BPM pulse", () => {
  const samples = Float32Array.from({ length: rate * 22 }, (_, i) => {
    const time = i / rate;
    const period = 60 / 138;
    const beat = time % period;
    const other = (time + 0.12) % (60 / 92);
    const accent = Math.floor(time / period) % 4 === 0 ? 2 : 1;
    return accent * 0.25 * Math.sin(beat * 420) * Math.exp(-beat * 65) +
      0.2 * Math.sin(other * 920) * Math.exp(-other * 65);
  });
  const { tempo } = analyzeMusic(samples);
  const [first, second] = tempo.evidence;
  assert.ok(Math.abs(first.bpm - 138) < 0.5);
  assert.ok(Math.abs(second.bpm - 92) < 0.5);
  assert.ok(first.bars > second.bars);
  assert.ok(first.score > second.score);
  assert.equal(first.score, 0.58 * first.attacks + 0.17 * first.drums + 0.10 * first.bars + 0.15 * first.segments);
});

test("keeps the tempo and shifts its grid past leading silence", () => {
  const original = loop(138, [[54, 66, 70, 73]]);
  const padding = Math.round(0.37 * rate);
  const padded = new Float32Array(original.length + padding);
  padded.set(original, padding);
  const plain = analyzeMusic(original);
  const delayed = analyzeMusic(padded);
  assert.ok(Math.abs(delayed.audioStart - 0.37) < 0.03);
  assert.ok(Math.abs(delayed.tempo.bpm - plain.tempo.bpm) < 0.5);
  assert.ok(delayed.tempo.evidence[0].offset >= delayed.audioStart);
  assert.ok(Math.abs(delayed.tempo.evidence[0].offset - plain.tempo.evidence[0].offset - 0.37) < 0.06);
  const silentBuckets = Math.floor(0.34 / delayed.waveform.step);
  assert.ok(delayed.waveform.peaks.slice(0, silentBuckets).every(peak => peak === 0));
  assert.ok(delayed.waveform.peaks.slice(silentBuckets).some(peak => peak > 0));
});

test("smart grid follows a phase jump and reports bar markers", async () => {
  const { followBeatGrid, gridTags } = await import("../lib/beat-grid.ts");
  const step = 0.02;
  const peaks = Array(800).fill(0);
  for (let beat = 0; beat < 30; beat++) {
    const time = 0.2 + beat * 0.5 + (beat >= 12 ? 0.18 : 0);
    peaks[Math.round(time / step)] = 220;
  }
  const grid = followBeatGrid({ peaks, step }, 120, 0.2, 15.5);
  assert.ok(Math.abs(grid[8] - 4.2) < 0.025);
  assert.ok(Math.abs(grid[16] - 8.38) < 0.045);
  const tags = gridTags(grid, 4);
  assert.equal(tags[0].seconds, 0.2);
  assert.ok(Math.abs(tags[4].seconds - 8.38) < 0.045);
  assert.deepEqual(followBeatGrid({ peaks: peaks.map(() => 0), step }, 120, 0.2, 15.5), []);
});

test("WAV tags preserve the PCM bytes and any existing labeled cue", async () => {
  const { decodedWave, markWave } = await import("../lib/wave-markers.ts");
  const values = [0, 18422 / 32767, -2645 / 32768, 1, -1];
  const source = decodedWave({
    length: values.length, numberOfChannels: 1, sampleRate: 44100,
    getChannelData: () => Float32Array.from(values),
  }, 16);
  const original = Buffer.from(await source.arrayBuffer());
  assert.deepEqual([0, 1, 2, 3, 4].map(index => original.readInt16LE(44 + index * 2)),
    [0, 18422, -2645, 32767, -32768]);
  const first = await markWave(source, [{ seconds: 1 / 44100, label: "Original" }]);
  const result = Buffer.from(await (await markWave(first, [{ seconds: 3 / 44100, label: "Compas 2" }])).arrayBuffer());
  assert.equal(result.readUInt32LE(4), result.length - 8);
  assert.deepEqual(result.subarray(12, original.length), original.subarray(12));
  const cue = result.indexOf("cue ", original.length);
  assert.equal(result.readUInt32LE(cue + 8), 2);
  assert.equal(result.readUInt32LE(cue + 12 + 20), 1);
  assert.equal(result.readUInt32LE(cue + 12 + 24 + 20), 3);
  assert.ok(result.includes("Original"));
  assert.ok(result.includes("Compas 2"));
});

test("tempo monitoring uses the local measure and a cumulative average at the playhead", async () => {
  const { monitorGridTempo } = await import("../lib/beat-grid.ts");
  const beats = [0.2, 0.7, 1.2, 1.7, 2.2, 2.8, 3.4, 4, 4.6];
  assert.equal(monitorGridTempo(beats, 0.6, 4), null);
  assert.equal(monitorGridTempo(beats, 2.2, 4).local, 120);
  const later = monitorGridTempo(beats, 4.8, 4);
  assert.ok(Math.abs(later.local - 100) < 0.001);
  assert.ok(Math.abs(later.average - 109.0909) < 0.001);
});

test("MIDI carries tempo changes, a time signature and bar markers at the grid ticks", async () => {
  const { gridMidi } = await import("../lib/grid-midi.ts");
  const bytes = Buffer.from(gridMidi([0.37, 0.87, 1.37, 1.97, 2.57, 3.17], 4));
  assert.equal(bytes.toString("ascii", 0, 4), "MThd");
  assert.equal(bytes.readUInt16BE(8), 0);
  assert.equal(bytes.readUInt16BE(12), 480);
  assert.equal(bytes.readUInt32BE(18), bytes.length - 22);
  let offset = 22;
  let tick = 0;
  const events = [];
  function readVariableLength() {
    let value = 0;
    for (let byte; (byte = bytes[offset++]) !== undefined;) {
      value = (value << 7) | (byte & 127);
      if (byte < 128) return value;
    }
    throw new Error("Truncated MIDI event");
  }
  while (offset < bytes.length) {
    tick += readVariableLength();
    assert.equal(bytes[offset++], 0xff);
    const type = bytes[offset++];
    const length = readVariableLength();
    events.push({ tick, type, data: bytes.subarray(offset, offset + length) });
    offset += length;
  }
  assert.deepEqual(events.filter(event => event.type === 0x51).map(event => [event.tick, event.data.readUIntBE(0, 3)]),
    [[0, 500000], [960, 600000]]);
  assert.deepEqual(events.filter(event => event.type === 0x06).map(event => [event.tick, event.data.toString()]),
    [[0, "Compas 1"], [1920, "Compas 2"]]);
  assert.deepEqual([...events.find(event => event.type === 0x58).data], [4, 2, 24, 8]);
  assert.equal(events.at(-1).tick, 2400);
});

test("CHOPPER places uneven bars on a fixed grid and keeps the pitch of sustained audio", async () => {
  const { chopperPlan, warpAudio } = await import("../lib/chopper-dsp.ts");
  const sampleRate = 8000;
  const marks = [0.2, 2.32, 4.2, 6.3];
  const plan = chopperPlan(marks, 6.9, 120, 4);
  assert.deepEqual(plan.output.slice(0, 5), [0, 0.2, 2.2, 4.2, 6.2]);
  const source = Float32Array.from({ length: sampleRate * 6.9 }, (_, i) => 0.4 * Math.sin(2 * Math.PI * 440 * i / sampleRate));
  const [stretched, inverted] = warpAudio([source, source.map(sample => -sample)], plan, sampleRate);
  assert.equal(stretched.length, Math.round(plan.output.at(-1) * sampleRate));
  assert.ok(stretched.every((sample, index) => Math.abs(sample + inverted[index]) < 0.000001));
  for (const begin of [0.5, 2.5, 4.5]) {
    let crossings = 0;
    const first = Math.round(begin * sampleRate);
    for (let i = first + 1; i < first + sampleRate; i++) {
      if (stretched[i - 1] < 0 && stretched[i] >= 0) crossings++;
    }
    assert.ok(Math.abs(crossings - 440) < 5, String(crossings));
  }
  assert.throws(() => chopperPlan([0, 2, 1], 4, 120, 4), /orden/);
});

test("accepts dot-prefixed Gemini key formats without accepting extra pasted text", async () => {
  const { isGeminiKeyFormat } = await import("../lib/gemini-key-format.ts");
  assert.equal(isGeminiKeyFormat("AQ.synthetic-test-key_0000000000000"), true);
  assert.equal(isGeminiKeyFormat("legacy-test-key_0000000000000000000"), true);
  assert.equal(isGeminiKeyFormat("token AQ.synthetic-test-key_00000000"), false);
});

test("HARMONY quantizes a changing bassline, merges notes and retains silences", async () => {
  const { detectBass, bassRate } = await import("../lib/harmony-bass.ts");
  const { bassMidi } = await import("../lib/grid-midi.ts");
  const samples = Float32Array.from({ length: 6 * bassRate }, (_, index) => {
    const time = index / bassRate;
    const midi = time < 1 ? 33 : time < 2 ? null : time < 4 ? 36 : 40;
    return midi == null ? 0 : 0.42 * Math.sin(2 * Math.PI * noteFrequency(midi) * time) +
      0.1 * Math.sin(2 * Math.PI * 1200 * time);
  });
  const notes = detectBass(samples, [0, 2, 4, 6], 4);
  assert.deepEqual(notes.map(note => [note.midi, note.step, note.length]), [[33, 0, 8], [36, 16, 16], [40, 32, 16]]);
  const midi = Buffer.from(bassMidi(notes, 120, 4, 48));
  assert.equal(midi.toString("ascii", 0, 4), "MThd");
  assert.equal(midi.readUInt32BE(18), midi.length - 22);
  assert.ok(midi.includes(Buffer.from([0x90, 33, 86])));
  assert.ok(midi.includes(Buffer.from([0x87, 0x40, 0x90, 36, 86])));
  assert.deepEqual(detectBass(new Float32Array(samples.length), [0, 2, 4, 6], 4), []);
});
