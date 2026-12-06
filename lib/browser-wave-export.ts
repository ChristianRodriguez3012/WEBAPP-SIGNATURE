import { parseBlob } from "music-metadata";
import { decodedWave, markWave } from "./wave-markers";

export async function exportMarkedWave(file: File, markers: { seconds: number; label: string }[]) {
  if (/\.wav$/i.test(file.name)) return markWave(file, markers);
  const { format } = await parseBlob(file, { skipCovers: true });
  const rate = format.sampleRate;
  if (!rate || !Number.isFinite(rate)) throw new Error("No se pudo leer la frecuencia original del audio.");
  const context = new OfflineAudioContext(1, 1, rate);
  const audio = await context.decodeAudioData(await file.arrayBuffer());
  if (audio.sampleRate !== rate) throw new Error("El navegador cambió la frecuencia al decodificar el archivo.");
  const sourceBits = /\.flac$/i.test(file.name) ? format.bitsPerSample : undefined;
  return markWave(decodedWave(audio, sourceBits), markers);
}
