"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatMark, hasLineTime, parseLyrics } from "../lib/lyrics";
import type { ConfidenceBand } from "../lib/takenote/confidence";
import type { ExportLine } from "../lib/takenote/exports";
import { trackLabels } from "../lib/takenote/tracks";
import { waveformPeaks } from "../lib/takenote/waveform";

type TimelineTrack = { id: string; file: File; duration: number };
type Wave = { path?: string; error?: string };

export type TimeRange = { start: number; end: number };

function preciseMark(seconds: number) {
  const ms = Math.round(seconds * 1000);
  return String(Math.floor(ms / 60000)).padStart(2, "0") + ":" +
    String(Math.floor(ms / 1000) % 60).padStart(2, "0") + "." + String(ms % 1000).padStart(3, "0");
}

export function TakenoteTimeline({ cues, tracks, fullMix, duration, time, lrc, seek, onEdit, onWordEnd, highlight, loop, setLoop, disabled }: {
  cues: ExportLine[]; tracks: TimelineTrack[]; fullMix: boolean; duration: number; time: number; lrc: string; seek: (time: number) => void;
  onEdit: (lrc: string, moved: { line: number; word: number; start: number; text: string; end: number }[]) => void;
  highlight: (track: string, start: number, text: string) => ConfidenceBand | undefined;
  onWordEnd: (line: number, word: number, start: number, text: string, end: number) => void; loop?: TimeRange; setLoop: (range?: TimeRange) => void; disabled: boolean;
}) {
  const [waves, setWaves] = useState(new Map<File, Wave>());
  const cache = useRef(new WeakMap<File, Promise<Wave>>());
  const [zoom, setZoom] = useState(1);
  const [position, setPosition] = useState(0);
  const [selected, setSelected] = useState<number>();
  const [selectedWord, setSelectedWord] = useState<number>();
  const [error, setError] = useState("");
  const [dragOffset, setDragOffset] = useState<{ row: number; word?: number; offset: number }>();
  const drag = useRef<{ x: number; width: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const lines = useMemo(() => lrc.split(/\r?\n/).flatMap((raw, row) => {
    if (!hasLineTime(raw)) return [];
    const [line] = parseLyrics(raw.trimStart());
    return line?.time === null || !line ? [] : [{ ...line, time: line.time, row }];
  }).sort((a, b) => a.time - b.time), [lrc]);
  const line = lines.find(item => item.row === selected);
  const length = Math.max(duration, lines.at(-1)?.time ?? 0, 1);
  const span = length / zoom;
  const start = (length - span) * position;
  const end = start + span;
  const percent = (seconds: number) => 100 * (seconds - start) / span;

  useEffect(() => {
    let current = true;
    async function prepare() {
      const available = new Map<File, Wave>();
      for (const track of tracks) {
        if (!current) return;
        let pending = cache.current.get(track.file);
        if (!pending) {
          pending = waveformPeaks(track.file).then(peaks => ({
            path: Array.from(peaks, (peak, index) => {
              const x = ((index + 0.5) * track.duration / peaks.length).toFixed(5);
              return `M${x} ${(50 - peak * 48).toFixed(2)}v${(peak * 96).toFixed(2)}`;
            }).join(" "),
          }), error => ({
            error: error instanceof Error ? error.message : "No se pudo generar la forma de onda.",
          }));
          cache.current.set(track.file, pending);
        }
        available.set(track.file, await pending);
        if (current) setWaves(new Map(available));
      }
      if (current && !tracks.length) setWaves(available);
    }
    void prepare();
    return () => { current = false; };
  }, [tracks]);

  function nudge(delta: number, wordIndex?: number, row = selected) {
    const line = lines.find(item => item.row === row);
    if (!line) return;
    const word = wordIndex === undefined ? undefined : line.words[wordIndex];
    if (wordIndex !== undefined && (!word || word.time === null)) return;
    const nextStart = word ? line.time : line.time + delta;
    const wordTimes = line.words.map((item, index) => item.time === null ? null :
      item.time + (wordIndex === undefined || wordIndex === index ? delta : 0));
    const times = [nextStart, ...wordTimes.filter((mark): mark is number => mark !== null)];
    if (times.some((mark, index) => mark < 0 || (duration > 0 && mark >= duration) ||
      (index > 0 && mark < times[index - 1] - 0.000001))) {
      setError("El ajuste saldría del audio o cambiaría el orden de las palabras.");
      return;
    }
    const rows = lrc.split(/\r?\n/);
    rows[line.row] = "[" + preciseMark(nextStart) + "]" + line.words.map((item, index) =>
      (wordTimes[index] === null ? "" : "<" + preciseMark(wordTimes[index]!) + ">") + item.text).join("");
    setError("");
    const oldIndex = lines.indexOf(line);
    const newIndex = lines.filter(item => item.row !== line.row &&
      (item.time < nextStart || (item.time === nextStart && item.row < line.row))).length;
    const moved = line.words.flatMap((word, index) => {
      const start = wordTimes[index];
      if (word.time === null || start === null) return [];
      const previous = cues[oldIndex]?.words?.find(item => item.start === word.time && item.text === word.text.trim());
      if (!previous) return [];
      const end = start === word.time ? previous.end : Math.round((previous.end + (start - word.time)) * 1000) / 1000;
      return [{ line: newIndex, word: index, start, text: word.text, end, shifted: start !== word.time }];
    });
    if (moved.some(item => item.shifted && duration > 0 && item.end > duration + 0.0005001)) {
      setError("El final de una palabra saldría del audio.");
      return;
    }
    onEdit(rows.join("\n"), moved);
  }

  const next = line && (cues[lines.indexOf(line)]?.end ?? lines.find(item => item.time > line.time)?.time ?? duration);
  const regions = lines.flatMap((item, index) => {
    const cue = cues[index];
    const words = item.words.flatMap((word, wordIndex) => {
      if (word.time === null || !word.text.trim()) return [];
      const timed = cue?.words?.find(candidate => candidate.start === word.time && candidate.text === word.text.trim());
      const right = timed?.end ?? item.words[wordIndex + 1]?.time ?? cue?.end ?? word.time;
      return [{ text: word.text.trim(), start: word.time, end: right, wordIndex: wordIndex as number | undefined }];
    });
    return (words.length ? words : [{
      text: item.words.map(word => word.text).join("").trim(),
      start: item.time, end: cue?.end ?? item.time, wordIndex: undefined,
    }]).map(region => ({ ...region, row: item.row, track: cue?.track ?? "lead-1" }));
  });

  function changeEnd(wordIndex: number, delta: number) {
    if (!line) return;
    const index = lines.indexOf(line);
    const word = line.words[wordIndex];
    if (word?.time == null) return;
    const cue = cues[index];
    const current = cue?.words?.find(item => item.start === word.time && item.text === word.text.trim());
    if (!current) return;
    const end = Math.round((current.end + delta) * 1000) / 1000;
    const nextWord = line.words.slice(wordIndex + 1).find(item => item.time !== null)?.time;
    const nextLine = cues.slice(index + 1).find(item => item.track === cue.track && item.start !== undefined)?.start;
    const upper = Math.min(duration || Infinity, nextWord ?? nextLine ?? Infinity);
    if (end <= word.time || end > upper + 0.000001) {
      setError("El final debe quedar después del inicio y antes de la siguiente marca de la pista o del final del audio.");
      return;
    }
    setError("");
    onWordEnd(index, wordIndex, word.time, word.text, end);
  }

  function choose(row: number, seconds: number, wordIndex?: number) {
    setSelected(row);
    setSelectedWord(wordIndex);
    setError("");
    seek(seconds);
  }

  return <section className="takenote-timeline" aria-label="Timeline de la letra">
    <div className="actions">
      <label>Zoom <select value={zoom} onChange={event => setZoom(Number(event.target.value))}>
        {[1, 2, 4, 8, 16].map(value => <option key={value} value={value}>{value}×</option>)}
      </select></label>
      {zoom > 1 && <label>Desplazar <input type="range" min={0} max={1} step={0.001}
        value={position} onChange={event => setPosition(Number(event.target.value))} /></label>}
      <button disabled={!loop && (!tracks.length || !line || !next || next <= line.time)}
        aria-pressed={!!loop} onClick={() => {
          if (loop) setLoop(undefined);
          else if (line && next) { setLoop({ start: line.time, end: next }); seek(line.time); }
        }}>{loop ? "Quitar bucle" : "Bucle de la línea"}</button>
    </div>
    <div className="takenote-ruler">{Array.from({ length: 5 }, (_, index) =>
      <time key={index}>{formatMark(start + index * span / 4)}</time>)}</div>
    {tracks.length ? tracks.map(track => {
      const label = fullMix ? "Mezcla original" : trackLabels[track.id as keyof typeof trackLabels];
      const wave = waves.get(track.file);
      const blocks = regions.filter(region => (fullMix || track.id === region.track) &&
        region.start < end && Math.max(region.end, region.start + 0.01) > start);
      return <div className="takenote-wave-track" key={track.id}>
        <strong>{label}</strong>
        <div className="takenote-wave-lane">
        <button type="button" className="takenote-wave" aria-label={`Situar cursor en la forma de onda de ${label}`}
          onClick={event => {
            if (!event.detail) { seek(start); return; }
            const rect = event.currentTarget.getBoundingClientRect();
            seek(start + (event.clientX - rect.left) / rect.width * span);
          }}>
          {wave?.path ? <svg viewBox={`${start} 0 ${span} 100`} preserveAspectRatio="none" aria-hidden="true">
            <path d={wave.path} vectorEffect="non-scaling-stroke" strokeWidth=".8" />
          </svg> : <span>{wave?.error ?? "Preparando forma de onda…"}</span>}
          {time >= start && time <= end && <i style={{ left: percent(time) + "%" }} />}
        </button>
        {blocks.map(block => {
          const left = Math.max(0, percent(block.start));
          const width = Math.min(100, percent(Math.max(block.start + 0.01, block.end))) - left;
          return <button type="button" className="takenote-word-block" key={`${block.row}:${block.wordIndex}`}
            style={{
              left: left + "%", width: width + "%",
              transform: dragOffset?.row === block.row && dragOffset.word === block.wordIndex
                ? `translateX(${dragOffset.offset}px)` : undefined,
            }}
            data-confidence={block.wordIndex === undefined ? undefined : highlight(block.track, block.start, block.text)}
            title={`${block.text} · ${preciseMark(block.start)}`}
            aria-label={`${label}: ${block.text}, ${preciseMark(block.start)}`}
            aria-pressed={selected === block.row && selectedWord === block.wordIndex}
            onPointerDown={event => {
              if (disabled || event.button !== 0) return;
              const width = event.currentTarget.parentElement?.getBoundingClientRect().width;
              if (!width) return;
              suppressClick.current = false;
              drag.current = { x: event.clientX, width, moved: false };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={event => {
              if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
              const offset = event.clientX - drag.current.x;
              if (!drag.current.moved && Math.abs(offset) < 4) return;
              drag.current.moved = true;
              setDragOffset({ row: block.row, word: block.wordIndex, offset });
            }}
            onPointerUp={event => {
              const state = drag.current;
              if (!state || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
              drag.current = null;
              setDragOffset(undefined);
              if (!state.moved) return;
              suppressClick.current = true;
              const delta = Math.round((event.clientX - state.x) / state.width * span * 1000) / 1000;
              setSelected(block.row);
              setSelectedWord(block.wordIndex);
              if (delta) nudge(delta, block.wordIndex, block.row);
            }}
            onLostPointerCapture={() => {
              drag.current = null;
              setDragOffset(undefined);
            }}
            onClick={() => {
              if (suppressClick.current) { suppressClick.current = false; return; }
              choose(block.row, block.start, block.wordIndex);
            }}>{block.text}</button>;
        })}
        </div>
      </div>;
    }) : <p>Selecciona el audio original para ver la forma de onda.</p>}
    {!tracks.length && <div className="takenote-cues" aria-label="Marcas de letras">
      {lines.filter(item => item.time >= start && item.time <= end).map(item => <button key={item.row}
        type="button" aria-pressed={item.row === selected} onClick={() => choose(item.row, item.time)}>
        <time>{preciseMark(item.time)}</time> {item.words.map(word => word.text).join("").trim()}
      </button>)}
    </div>}
    {!lines.length && <p>Añade marcas LRC en el editor para situar la letra.</p>}
    {line && <div className="takenote-timing-controls">
      <div className="actions"><strong>Inicio de línea</strong>
        <button disabled={disabled} onClick={() => nudge(-0.01)}>−10 ms</button>
        <button disabled={disabled} onClick={() => nudge(0.01)}>+10 ms</button>
      </div>
      {line.words.map((word, index) => word.time === null || (selectedWord !== undefined && selectedWord !== index) ? null : <div className="actions" key={index}>
        <span>{word.text} · {preciseMark(word.time)}</span>
        <button disabled={disabled} aria-label={`Adelantar ${word.text.trim()} 10 ms`} onClick={() => nudge(-0.01, index)}>−10 ms</button>
        <button disabled={disabled} aria-label={`Retrasar ${word.text.trim()} 10 ms`} onClick={() => nudge(0.01, index)}>+10 ms</button>
      </div>)}
      {selectedWord !== undefined && (() => {
        const word = line.words[selectedWord];
        const timing = cues[lines.indexOf(line)]?.words?.find(item => item.start === word?.time && item.text === word?.text.trim());
        return timing && <div className="actions">
          <span>Final de {word.text.trim()} · {preciseMark(timing.end)}</span>
          <button disabled={disabled} aria-label="Acortar final 10 ms" onClick={() => changeEnd(selectedWord, -0.01)}>−10 ms</button>
          <button disabled={disabled} aria-label="Extender final 10 ms" onClick={() => changeEnd(selectedWord, 0.01)}>+10 ms</button>
        </div>;
      })()}
      {error && <p role="alert">{error}</p>}
    </div>}
  </section>;
}
