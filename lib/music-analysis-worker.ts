import { analyzeMusic } from "./music-analysis";

self.addEventListener("message", (event: MessageEvent<Float32Array>) => {
  try {
    self.postMessage({ result: analyzeMusic(event.data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Falló el análisis musical." });
  }
});
