import { chopperPlan, warpAudio } from "./chopper-dsp";

self.addEventListener("message", event => {
  const { channels, rate, marks, bpm, meter } = event.data as {
    channels: Float32Array[]; rate: number; marks: number[]; bpm: number; meter: number;
  };
  try {
    const duration = channels[0].length / rate;
    const plan = chopperPlan(marks, duration, bpm, meter);
    const output = warpAudio(channels, plan, rate);
    self.postMessage({ output, plan }, { transfer: output.map(channel => channel.buffer) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "No se pudo ajustar el audio." });
  }
});
