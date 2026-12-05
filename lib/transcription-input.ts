import { parseBlob } from "music-metadata";
import { ProviderError } from "./gemini";

export async function transcriptionMime(file: File, durationLimit: number) {
  const isWav = /\.wav$/i.test(file.name);
  let metadata;
  try {
    metadata = await parseBlob(file, { duration: true, skipCovers: true });
  } catch {
    throw new ProviderError("El audio está corrupto o no se pudo identificar como WAV o MP3.", 422);
  }
  const { format, quality } = metadata;
  const validFormat = isWav
    ? format.container === "WAVE" && ["PCM", "IEEE_FLOAT"].includes(format.codec ?? "")
    : format.container === "MPEG" && / Layer 3$/.test(format.codec ?? "");
  if (!validFormat) throw new ProviderError("El contenido del archivo debe coincidir con un WAV PCM o un MP3.", 422);
  if (quality.warnings.some(warning => /data chunk length exceeding file length/i.test(warning.message))) {
    throw new ProviderError("El WAV está incompleto. Exporta una copia íntegra antes de transcribirlo.", 422);
  }
  if (!format.duration || !Number.isFinite(format.duration) || format.duration < 0) {
    throw new ProviderError("No se pudo medir la duración del audio.", 422);
  }
  const samplesDuration = (format.numberOfSamples ?? 0) / (format.sampleRate || 1);
  const paddedLimit = durationLimit + (isWav ? 0 : 0.12);
  if (format.duration > paddedLimit || samplesDuration > paddedLimit) {
    throw new ProviderError("El audio supera la duración máxima de " + durationLimit + " segundos.", 422);
  }
  return isWav ? "audio/wav" : "audio/mp3";
}
