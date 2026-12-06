import { useMemo } from "react";
import { beatIndexAt } from "../lib/beat-grid";
import type { MusicAnalysis } from "../lib/music-analysis";

export function KeyscanWaveform({ waveform, position, duration, bpm, start, audioStart, meter, grid, active, seek }: {
  waveform?: MusicAnalysis["waveform"]; position: number; duration: number; bpm?: number;
  start: number; audioStart: number; meter: number; grid: number[]; active: boolean; seek: (seconds: number) => void;
}) {
  const interval = bpm ? 60 / bpm : 0;
  const span = Math.min(duration || 8, 8);
  const windowStart = Math.min(Math.floor(position / span) * span, Math.max(0, duration - span));
  const windowEnd = windowStart + span;
  const x = (time: number) => (time - windowStart) * 600 / span;
  const shape = useMemo(() => {
    if (!waveform) return "";
    const first = Math.floor(windowStart / waveform.step);
    const last = Math.ceil(windowEnd / waveform.step);
    return waveform.peaks.slice(first, last).map((peak, index) => {
      const time = (first + index + 0.5) * waveform.step;
      const center = ((time - windowStart) * 600 / span).toFixed(1);
      const height = peak / 255 * 40;
      return "M" + center + " " + (52 - height).toFixed(1) + "v" + (2 * height).toFixed(1);
    }).join("");
  }, [waveform, windowStart, windowEnd, span]);
  const lines: { time: number; bar: boolean; hit: boolean }[] = [];
  if (grid.length) {
    for (let beat = beatIndexAt(grid, windowStart); grid[beat] < windowEnd; beat++) {
      const time = grid[beat];
      lines.push({ time, bar: beat % meter === 0, hit: active && position >= time && position - time < 0.075 });
    }
  } else if (interval) {
    const firstBeat = Math.ceil((Math.max(windowStart, audioStart) - start) / interval);
    for (let beat = firstBeat; start + beat * interval < windowEnd; beat++) {
      const time = start + beat * interval;
      lines.push({ time, bar: beat % meter === 0, hit: active && position >= time && position - time < 0.075 });
    }
  }
  return <div className="keyscan-wave">
    <svg viewBox="0 0 600 104" preserveAspectRatio="none" role="img"
      aria-label="Forma de onda del audio, rejilla del metrónomo y posición de reproducción"
      onClick={event => {
        const bounds = event.currentTarget.getBoundingClientRect();
        seek(windowStart + (event.clientX - bounds.left) / bounds.width * span);
      }}>
      <path d="M0 52h600" className="keyscan-wave-middle" />
      {shape && <path d={shape} className="keyscan-wave-signal" />}
      {lines.map(({ time, bar, hit }) => <line key={time} x1={x(time)} x2={x(time)} y1={bar || hit ? 0 : 13} y2={bar || hit ? 104 : 91}
        className={"keyscan-click-line" + (bar ? " downbeat" : "") + (hit ? " hit" : "")} />)}
      <line x1={x(position)} x2={x(position)} y1="0" y2="104" className="keyscan-playhead" />
    </svg>
    {!waveform && <small>Analiza el archivo para ver la forma de onda.</small>}
  </div>;
}
