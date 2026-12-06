import { analysisSampleRate, browserMusicLimits, type MusicAnalysis } from "./music-analysis";

export async function analyzeInBrowser(file: File): Promise<MusicAnalysis> {
  if (!window.OfflineAudioContext || !window.Worker) {
    throw new Error("Este navegador no admite el análisis local. Prueba en otro navegador o abre SIGNATURE en tu PC.");
  }
  const context = new OfflineAudioContext(1, 1, analysisSampleRate);
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error("El navegador no pudo decodificar el audio. Comprueba el formato o prueba un WAV PCM.");
  }
  if (decoded.duration > browserMusicLimits.seconds + 0.1 || decoded.numberOfChannels > 2) {
    throw new Error(`Selecciona audio mono o estéreo de hasta ${browserMusicLimits.seconds / 60} minutos para analizarlo en el navegador.`);
  }
  if (decoded.sampleRate !== analysisSampleRate) throw new Error("Este navegador no pudo preparar el audio para el análisis.");
  const left = decoded.getChannelData(0);
  const samples = left.slice();
  if (decoded.numberOfChannels > 1) {
    const right = decoded.getChannelData(1);
    for (let i = 0; i < samples.length; i++) samples[i] = left[i] * 0.55 + right[i] * 0.45;
  }
  const worker = new Worker(new URL("./music-analysis-worker.ts", import.meta.url));
  try {
    return await new Promise<MusicAnalysis>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("El análisis tardó demasiado. Prueba con un fragmento más corto.")), 60000);
      worker.onmessage = (event: MessageEvent<{ result?: MusicAnalysis; error?: string }>) => {
        clearTimeout(timeout);
        if (event.data.result) resolve(event.data.result);
        else reject(new Error(event.data.error || "No se pudo analizar el audio."));
      };
      worker.onerror = () => {
        clearTimeout(timeout);
        reject(new Error("No se pudo iniciar el análisis en el navegador."));
      };
      worker.postMessage(samples, [samples.buffer]);
    });
  } finally {
    worker.terminate();
  }
}
