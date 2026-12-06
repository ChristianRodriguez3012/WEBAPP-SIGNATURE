import { bassRate, type BassNote } from "./harmony-bass";
import { decodedWave } from "./wave-markers";

export async function detectBassInBrowser(file: File, marks: number[], meter: number) {
  if (!window.OfflineAudioContext || !window.Worker) throw new Error("Este navegador no admite el análisis de bajo.");
  const decoder = new OfflineAudioContext(1, 1, bassRate);
  const audio = await decoder.decodeAudioData(await file.arrayBuffer()).catch(() => {
    throw new Error("No se pudo decodificar el audio para analizar el bajo.");
  });
  if (audio.sampleRate !== bassRate || audio.numberOfChannels > 2) throw new Error("Usa audio mono o estéreo compatible.");
  const start = Math.max(0, Math.floor((marks[0] - 0.06) * bassRate));
  const end = Math.min(audio.length, Math.ceil((marks[marks.length - 1] + 0.06) * bassRate));
  if (end <= start) throw new Error("El tramo seleccionado está fuera del audio.");
  const samples = audio.getChannelData(0).slice(start, end);
  if (audio.numberOfChannels === 2) {
    const right = audio.getChannelData(1);
    for (let i = 0; i < samples.length; i++) samples[i] = 0.55 * samples[i] + 0.45 * right[start + i];
  }
  const worker = new Worker(new URL("./harmony-worker.ts", import.meta.url));
  try {
    return await new Promise<BassNote[]>((resolve, reject) => {
      worker.onmessage = event => event.data.error ? reject(new Error(event.data.error)) : resolve(event.data.notes);
      worker.onerror = () => reject(new Error("No se pudo iniciar la detección del bajo."));
      worker.postMessage({ samples, marks: marks.map(time => time - start / bassRate), meter }, [samples.buffer]);
    });
  } finally {
    worker.terminate();
  }
}

export function previewBass(notes: BassNote[], bpm: number, steps: number) {
  const rate = 16000;
  const secondsPerStep = 15 / bpm;
  const samples = new Float32Array(Math.ceil(steps * secondsPerStep * rate));
  for (const note of notes) {
    const start = Math.round(note.step * secondsPerStep * rate);
    const end = Math.min(samples.length, Math.round((note.step + note.length) * secondsPerStep * rate));
    const angular = 2 * Math.PI * 440 * 2 ** ((note.midi - 69) / 12) / rate;
    for (let i = start; i < end; i++) {
      const offset = i - start;
      const fade = Math.min(1, offset / (rate * 0.007), (end - i) / (rate * 0.012));
      samples[i] = fade * (0.32 * Math.sin(angular * offset) + 0.1 * Math.sin(2 * angular * offset));
    }
  }
  return decodedWave({ sampleRate: rate, length: samples.length, numberOfChannels: 1, getChannelData: () => samples }, 16, false);
}
