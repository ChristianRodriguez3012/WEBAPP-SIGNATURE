import { decodedWave } from "./wave-markers";

export async function prepareBrowserTranscription(file: File, duration: number, maxBytes: number) {
  if (!window.OfflineAudioContext) throw new Error("Este navegador no puede preparar la copia. Prueba con un MP3 más ligero.");
  const formats = [[16000, 16], [12000, 16], [8000, 16], [12000, 8], [8000, 8]] as const;
  const format = formats.find(([rate, bits]) =>
    Number.isFinite(duration) && duration > 0 && Math.ceil((duration + 0.25) * rate) * bits / 8 + 64 <= maxBytes);
  if (!format) throw new Error("El audio es demasiado largo para una copia ligera. Usa un MP3 o un fragmento más corto.");
  const [rate, bits] = format;
  const context = new OfflineAudioContext(1, 1, rate);
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error("El navegador no pudo preparar el audio. Prueba con WAV PCM o MP3.");
  }
  if (decoded.sampleRate !== rate || decoded.length * bits / 8 + 64 > maxBytes || decoded.numberOfChannels > 2) {
    throw new Error("La copia no cabe en el límite de envío. Usa un MP3 mono o un fragmento más corto.");
  }
  const mono = decoded.getChannelData(0);
  if (decoded.numberOfChannels === 2) {
    const right = decoded.getChannelData(1);
    for (let i = 0; i < mono.length; i++) mono[i] = 0.55 * mono[i] + 0.45 * right[i];
  }
  return decodedWave({ sampleRate: rate, length: mono.length, numberOfChannels: 1, getChannelData: () => mono }, bits, false);
}
