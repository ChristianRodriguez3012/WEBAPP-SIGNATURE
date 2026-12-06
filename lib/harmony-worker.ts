import { detectBass } from "./harmony-bass";

self.addEventListener("message", event => {
  const { samples, marks, meter } = event.data as { samples: Float32Array; marks: number[]; meter: number };
  try {
    self.postMessage({ notes: detectBass(samples, marks, meter) });
  } catch {
    self.postMessage({ error: "No se pudo analizar el bajo." });
  }
});
