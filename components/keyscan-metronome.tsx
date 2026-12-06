"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { beatIndexAt, followBeatGrid, gridTags, monitorGridTempo } from "../lib/beat-grid";
import { basename, download } from "../lib/client-media";
import { gridMidi } from "../lib/grid-midi";
import type { MusicAnalysis } from "../lib/music-analysis";
import type { BeatGridInput } from "../lib/beat-grid";
import { KeyscanIcon } from "./keyscan-icons";
import { KeyscanWaveform } from "./keyscan-waveform";
import { Field, Status, useBlobUrl, useJob } from "./common";

export type TempoTrial = { bpm: number; label: string; start?: number };

export function KeyscanMetronome({ file, trials, bpm, audioStart, waveform, openChopper, openHarmony, confirm }: {
  file: File; trials: TempoTrial[]; bpm: number | null; audioStart: number; waveform?: MusicAnalysis["waveform"]; openChopper: (input: BeatGridInput) => void; openHarmony: (input: BeatGridInput) => void; confirm: (value: number) => void;
}) {
  const url = useBlobUrl(file);
  const player = useRef<HTMLAudioElement>(null);
  const audioContext = useRef<AudioContext | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [smart, setSmart] = useState(false);
  const trackGain = useRef<GainNode | null>(null);
  const clickGain = useRef<GainNode | null>(null);
  const [trackVolume, setTrackVolume] = useState(28);
  const [clickVolume, setClickVolume] = useState(85);
  const [trialBpm, setTrialBpm] = useState<number>();
  const [fineTempo, setFineTempo] = useState<{ suggestion: number; value: number }>();
  const [marker, setMarker] = useState<number>();
  const [meter, setMeter] = useState(4);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [message, setMessage] = useState("");
  const trial = trials.find(option => option.bpm === trialBpm) ??
    trials.find(option => option.bpm === bpm) ?? trials[0];
  const tempo = fineTempo && fineTempo.suggestion === trial?.bpm ? fineTempo.value : trial?.bpm;

  function tuneTempo(adjust: (current: number) => number) {
    if (!trial || tempo == null) return;
    const value = Math.min(400, Math.max(20, Math.round(adjust(tempo) * 1000) / 1000));
    setFineTempo({ suggestion: trial.bpm, value });
  }
  const tempoAdjusted = tempo != null && tempo !== trial?.bpm;
  const tempoLabel = tempo?.toLocaleString("es", { maximumFractionDigits: 3 });
  const suggestedStart = trial?.start;
  const start = marker ?? (meter === 4 ? suggestedStart : undefined) ?? audioStart;

  const grid = useMemo(() =>
    enabled && smart && waveform && tempo && duration > start
      ? followBeatGrid(waveform, tempo, start, duration) : [],
  [enabled, smart, waveform, tempo, start, duration]);
  const exportJob = useJob();
  const tags = useMemo(() => gridTags(grid, meter), [grid, meter]);
  const gridInput = waveform && tempo != null && tags.length > 1
    ? { file, marks: tags.map(tag => tag.seconds), bpm: tempo, meter, duration, waveform }
    : undefined;
  const tempoMonitor = smart ? monitorGridTempo(grid, position, meter) : null;
  const monitorFormat = (value?: number) => value?.toLocaleString("es", {
    minimumFractionDigits: 1, maximumFractionDigits: 1,
  }) ?? "—";

  useEffect(() => {
    if (trackGain.current) trackGain.current.gain.value = trackVolume / 100;
    else if (player.current) player.current.volume = trackVolume / 100;
    if (clickGain.current) clickGain.current.gain.value = clickVolume / 100;
  }, [trackVolume, clickVolume]);

  useEffect(() => () => {
    void audioContext.current?.close();
    audioContext.current = null;
  }, []);

  useEffect(() => {
    const media = player.current;
    const context = audioContext.current;
    const output = clickGain.current;
    if (!media || !context || !output || !enabled || !tempo) return;
    const interval = 60 / tempo;
    const clicks = new Set<OscillatorNode>();
    let last = Number.NEGATIVE_INFINITY;
    let buffering = false;

    function clear() {
      for (const click of clicks) click.stop();
      clicks.clear();
      last = Number.NEGATIVE_INFINITY;
    }

    function schedule() {
      if (!media || !context || !output || context.state !== "running" || media.paused || media.ended ||
          media.seeking || buffering || media.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return;
      const position = media.currentTime;
      if (position === 0) return;
      const from = Math.max(position - 0.012, audioStart);
      const index = Math.max(last + 1, grid.length ? beatIndexAt(grid, from) : Math.ceil((from - start) / interval));
      const time = grid.length ? grid[index] : start + index * interval;
      if (time == null || time >= media.duration) return;
      const delay = (time - position) / media.playbackRate;
      if (delay > 0.09) return;

      const at = context.currentTime + Math.max(0, delay);
      const click = context.createOscillator();
      const gain = context.createGain();
      click.frequency.value = index % meter === 0 ? 1500 : 1000;
      gain.gain.setValueAtTime(index % meter === 0 ? 0.72 : 0.48, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.035);
      click.connect(gain).connect(output);
      clicks.add(click);
      click.onended = () => { clicks.delete(click); click.disconnect(); gain.disconnect(); };
      click.start(at);
      click.stop(at + 0.04);
      last = index;
    }

    function wait() { buffering = true; clear(); }
    function resume() { buffering = false; schedule(); }
    const stops = ["pause", "ended", "seeking", "ratechange"] as const;
    for (const event of stops) media.addEventListener(event, clear);
    media.addEventListener("waiting", wait);
    media.addEventListener("playing", resume);
    media.addEventListener("seeked", resume);
    const timer = window.setInterval(schedule, 20);
    schedule();
    return () => {
      window.clearInterval(timer);
      for (const event of stops) media.removeEventListener(event, clear);
      media.removeEventListener("waiting", wait);
      media.removeEventListener("playing", resume);
      media.removeEventListener("seeked", resume);
      clear();
    };
  }, [enabled, tempo, meter, start, url, audioStart, grid]);

  async function toggle() {
    if (enabled) { setEnabled(false); setSmart(false); return; }
    try {
      const media = player.current;
      if (!media) return;
      if (!audioContext.current) {
        const context = new AudioContext();
        audioContext.current = context;
        trackGain.current = context.createGain();
        clickGain.current = context.createGain();
        trackGain.current.gain.value = trackVolume / 100;
        clickGain.current.gain.value = clickVolume / 100;
        context.createMediaElementSource(media).connect(trackGain.current).connect(context.destination);
        clickGain.current.connect(context.destination);
        media.volume = 1;
      }
      const context = audioContext.current;
      await context.resume();
      setEnabled(true);
      setMessage("");
    } catch {
      setMessage("El navegador no pudo activar el metrónomo.");
    }
  }

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => { if (player.current) setPosition(player.current.currentTime); }, 24);
    return () => window.clearInterval(timer);
  }, [playing]);

  function seek(seconds: number) {
    if (!player.current || !duration) return;
    const next = Math.max(0, Math.min(duration, seconds));
    player.current.currentTime = next;
    setPosition(next);
  }

  async function togglePlay() {
    const media = player.current;
    if (!media) return;
    if (!media.paused) { media.pause(); return; }
    try {
      await media.play();
      setMessage("");
    } catch {
      setMessage("No se pudo reproducir el audio.");
    }
  }

  function clock(seconds: number) {
    const whole = Math.floor(seconds);
    return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
  }

  const bars = tempo && duration && Number.isFinite(duration) ? Math.max(0, duration - start) * tempo / (60 * meter) : null;
  return <section className="keyscan-metronome" aria-label="Escucha y metrónomo">
    <header className="keyscan-studio-heading">
      <h2>Escucha</h2>
      <span>{clock(position)} / {clock(duration)}</span>
    </header>
    <KeyscanWaveform waveform={waveform} position={position} duration={duration} bpm={tempo}
      start={start} audioStart={audioStart} meter={meter} grid={grid} active={enabled && playing} seek={seek} />
    <audio ref={player} src={url} className="keyscan-audio-engine" aria-hidden="true" preload="metadata" aria-label="Audio para comprobar el tempo"
      onLoadedMetadata={event => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
      onPlaying={() => setPlaying(true)}
      onWaiting={() => setPlaying(false)}
      onPause={event => { setPlaying(false); setPosition(event.currentTarget.currentTime); }}
      onEnded={event => { setPlaying(false); setPosition(event.currentTarget.currentTime); }}
      onSeeked={event => setPosition(event.currentTarget.currentTime)} />
    <input className="keyscan-seek" aria-label="Posición del audio" type="range" min={0} max={duration || 1}
      step={0.01} value={position} disabled={!duration} onChange={event => seek(Number(event.target.value))} />
    <div className="keyscan-transport">
      <button type="button" className="keyscan-icon primary" aria-label={playing ? "Pausar audio" : "Reproducir audio"}
        title={playing ? "Pausar audio" : "Reproducir audio"} disabled={!url} onClick={() => void togglePlay()}>
        <KeyscanIcon name={playing ? "pause" : "play"} />
      </button>
      <button type="button" className="keyscan-icon keyscan-click-toggle" aria-label="Metrónomo" title="Metrónomo"
        aria-pressed={enabled} disabled={!tempo && !enabled} onClick={() => void toggle()}><KeyscanIcon name="metronome" /></button>
      <span className="keyscan-smart-control">
        <button type="button" className="keyscan-icon keyscan-click-toggle" aria-label="Metrónomo inteligente"
          disabled={!enabled || !tempo || !waveform} aria-pressed={smart} onClick={() => setSmart(!smart)}>
          <KeyscanIcon name="smartMetronome" />
        </button>
        <span className="keyscan-smart-tooltip" aria-hidden="true">Metrónomo inteligente</span>
      </span>
      <Field label="Tempo sugerido"><select value={tempoAdjusted ? "adjusted" : trial?.bpm ?? ""} disabled={!trials.length}
        onChange={event => {
          if (event.target.value === "adjusted") return;
          const next = Number(event.target.value);
          setTrialBpm(next);
          setFineTempo(undefined);
          if (next !== trial?.bpm) setMarker(undefined);
        }}>
        {tempoAdjusted && <option value="adjusted">{tempoLabel} BPM · Ajustado</option>}
        {!trials.length && <option value="">Analiza para ver el tempo</option>}
        {trials.map(option => <option key={option.bpm} value={option.bpm}>{option.bpm} BPM · {option.label}</option>)}
      </select></Field>
      <button type="button" className="keyscan-icon" aria-label="Usar este BPM" title="Usar este BPM"
        disabled={!tempo} onClick={() => { if (tempo) confirm(tempo); }}><KeyscanIcon name="check" /></button>
    </div>
    {tempo != null && <div className="keyscan-tempo-tune" role="group" aria-label="Ajuste fino del BPM">
      <output aria-live="polite">{tempoLabel} BPM</output>
      <button type="button" aria-label="Bajar 0,1 BPM" disabled={tempo <= 20}
        onClick={() => tuneTempo(value => value - 0.1)}>−0,1</button>
      <button type="button" aria-label="Subir 0,1 BPM" disabled={tempo >= 400}
        onClick={() => tuneTempo(value => value + 0.1)}>+0,1</button>
      <button type="button" aria-label="Redondear al medio BPM más cercano"
        disabled={tempo === Math.round(tempo * 2) / 2}
        onClick={() => tuneTempo(value => Math.round(value * 2) / 2)}>Redondear</button>
    </div>}
    {smart && grid.length > 1 && <dl className="keyscan-tempo-monitor" aria-label="Monitor de tempo">
      <div><dt>BPM del tramo</dt><dd>{monitorFormat(tempoMonitor?.local)}</dd></div>
      <div><dt>BPM medio hasta aquí</dt><dd>{monitorFormat(tempoMonitor?.average)}</dd></div>
    </dl>}
    <div className="keyscan-faders">
      <Field label={"Volumen beat · " + trackVolume + "%"}><input type="range" min={0} max={100} value={trackVolume}
        onChange={event => setTrackVolume(Number(event.target.value))} /></Field>
      <Field label={"Volumen metrónomo · " + clickVolume + "%"}><input type="range" min={0} max={100} value={clickVolume}
        onChange={event => setClickVolume(Number(event.target.value))} /></Field>
    </div>
    {grid.length > 1 && tempo != null && <div className="actions">
        {gridInput && <>
          <button type="button" className="primary" onClick={() => openChopper(gridInput)}>Abrir en CHOPPER</button>
          <button type="button" onClick={() => openHarmony(gridInput)}>Abrir en HARMONY</button>
        </>}
        <button type="button" disabled={exportJob.busy} onClick={() => exportJob.run("Preparando WAV con marcas…", async () => {
          const { exportMarkedWave } = await import("../lib/browser-wave-export");
          const output = await exportMarkedWave(file, tags.map(tag => ({ seconds: tag.seconds,
            label: "Compas " + tag.bar + (tag.bpm == null ? "" : " - " + tag.bpm.toFixed(2) + " BPM") })));
          download(output, basename(file.name) + "-marcas.wav");
          return "WAV con marcas listo.";
        })}>Exportar WAV con marcas</button>
        <button type="button" disabled={exportJob.busy} onClick={() => exportJob.run("Preparando mapa MIDI…", () => {
          download(new Blob([gridMidi(grid, meter)], { type: "audio/midi" }), basename(file.name) + "-tempo.mid");
        })}>Exportar mapa MIDI</button>
        <button type="button" onClick={() => download(new Blob([[
          "compas,segundos,bpm", ...tags.map(tag => [tag.bar, tag.seconds.toFixed(3), tag.bpm?.toFixed(3) ?? ""].join(",")),
        ].join("\n")], { type: "text/csv;charset=utf-8" }), basename(file.name) + "-marcas.csv")}>Exportar marcas CSV</button>
    </div>}
    {smart && <small>{grid.length > 1
      ? tags.length + " marcas de compás. El MIDI empieza en la primera marca del audio (" + grid[0].toFixed(3) + " s)."
      : "Hubo pocos ataques claros. Se está usando el pulso fijo."}</small>}
    <details className="disclosure">
      <summary>Alinear compás</summary>
      <Field label="Tiempos por compás"><select value={meter} onChange={event => setMeter(Number(event.target.value))}>
        <option value={4}>4/4</option><option value={3}>3/4</option><option value={2}>2/4</option>
      </select></Field>
    <div className="actions">
      <button type="button" onClick={() => { if (player.current) setMarker(player.current.currentTime); }}>Marcar inicio de compás</button>
      <button type="button" onClick={() => setMarker(Math.max(audioStart, start - 0.01))}>−10 ms</button>
      <button type="button" onClick={() => setMarker(start + 0.01)}>+10 ms</button>
      {marker != null && <button type="button" onClick={() => setMarker(undefined)}>Restablecer alineación</button>}
    </div>
    <p>Marca {marker != null ? "manual" : suggestedStart != null && meter === 4 ? "estimada" : "inicial"} a {start.toFixed(3)} s{bars !== null && " · " + bars.toFixed(1) + " compases desde esa marca"}.</p>

    {audioStart >= 0.02 && <small>Entrada audible a {audioStart.toFixed(3)} s.</small>}
    </details>
    <Status {...exportJob} />
    {message && <p role="alert">{message}</p>}
  </section>;
}
