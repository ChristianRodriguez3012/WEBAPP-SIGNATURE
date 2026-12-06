import { parseBlob } from "music-metadata";
import type { ChopperPlan } from "./chopper-dsp";
import { decodedWave, markWave } from "./wave-markers";

export async function renderChopper(file: File, marks: number[], bpm: number, meter: number) {
  const { format } = await parseBlob(file, { skipCovers: true });
  const rate = format.sampleRate;
  if (!rate || !format.numberOfChannels || format.numberOfChannels > 2) {
    throw new Error("CHOPPER requiere una pista mono o estéreo con frecuencia conocida.");
  }
  if (format.duration && format.duration * rate * format.numberOfChannels * 4 > 160 * 1024 * 1024) {
    throw new Error("El audio PCM es demasiado grande para el navegador. Prueba con un fragmento más corto.");
  }
  const context = new OfflineAudioContext(1, 1, rate);
  const input = await context.decodeAudioData(await file.arrayBuffer());
  if (input.sampleRate !== rate) throw new Error("El navegador cambió la frecuencia del audio.");
  const channels = Array.from({ length: input.numberOfChannels }, (_, index) => input.getChannelData(index).slice());
  // Browser duration and decoded sample length can differ slightly for compressed formats.
  const validMarks = marks.map(time => Math.min(time, input.duration));
  const worker = new Worker(new URL("./chopper-worker.ts", import.meta.url));
  let result: { output: Float32Array<ArrayBuffer>[]; plan: ChopperPlan };
  try {
    result = await new Promise((resolve, reject) => {
      worker.onmessage = event => event.data.error ? reject(new Error(event.data.error)) : resolve(event.data);
      worker.onerror = () => reject(new Error("No se pudo iniciar el procesador de CHOPPER."));
      worker.postMessage({ channels, rate, marks: validMarks, bpm, meter }, channels.map(channel => channel.buffer));
    });
  } finally {
    worker.terminate();
  }
  const float = /float/i.test(format.codec ?? "");
  const bits = /\.(wav|flac)$/i.test(file.name) && !float ? format.bitsPerSample : undefined;
  const wave = decodedWave({
    sampleRate: rate, length: result.output[0].length, numberOfChannels: result.output.length,
    getChannelData: index => result.output[index],
  }, bits, false);
  const first = validMarks[0];
  const blob = await markWave(wave, validMarks.map((_, index) => ({
    seconds: first + index * 60 * meter / bpm, label: "Compas " + (index + 1),
  })));
  return { blob, duration: result.plan.output[result.plan.output.length - 1] };
}
