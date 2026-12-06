"use client";

import { useEffect, useRef, useState } from "react";
import { Field, useBlobUrl } from "./common";

export type TempoTrial = { bpm: number; label: string; start?: number };

export function KeyscanMetronome({ file, trials, bpm, audioStart, confirm }: {
  file: File; trials: TempoTrial[]; bpm: number | null; audioStart: number; confirm: (value: number) => void;
}) {
  const url = useBlobUrl(file);
  const player = useRef<HTMLAudioElement>(null);
  const audioContext = useRef<AudioContext | null>(null);
  const [enabled, setEnabled] = useState(false);
  const trackGain = useRef<GainNode | null>(null);
  const clickGain = useRef<GainNode | null>(null);
  const [trackVolume, setTrackVolume] = useState(28);
  const [clickVolume, setClickVolume] = useState(85);
  const [trialBpm, setTrialBpm] = useState<number>();
  const [marker, setMarker] = useState<number>();
  const [meter, setMeter] = useState(4);
  const [duration, setDuration] = useState(0);
  const [message, setMessage] = useState("");
  const trial = trials.find(option => option.bpm === trialBpm) ??
    trials.find(option => option.bpm === bpm) ?? trials[0];
  const tempo = trial?.bpm;
  const suggestedStart = trial?.start;
  const start = marker ?? (meter === 4 ? suggestedStart : undefined) ?? audioStart;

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
      const index = Math.max(last + 1, Math.ceil((Math.max(position - 0.012, audioStart) - start) / interval));
      const delay = (start + index * interval - position) / media.playbackRate;
      if (delay > 0.09 || start + index * interval >= media.duration) return;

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
  }, [enabled, tempo, meter, start, url, audioStart]);

  async function toggle() {
    if (enabled) { setEnabled(false); return; }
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

  const bars = tempo && duration && Number.isFinite(duration) ? Math.max(0, duration - start) * tempo / (60 * meter) : null;
  return <details className="disclosure keyscan-metronome" onToggle={event => { if (!event.currentTarget.open) player.current?.pause(); }}>
    <summary>Comprobar tempo con metrónomo</summary>
    <div className="row">
      <Field label="Tempo sugerido"><select value={tempo ?? ""} disabled={!trials.length}
        onChange={event => { setTrialBpm(Number(event.target.value)); setMarker(undefined); }}>
        {!trials.length && <option value="">Analiza el audio para ver sugerencias</option>}
        {trials.map(option => <option key={option.bpm} value={option.bpm}>{option.bpm} BPM · {option.label}</option>)}
      </select></Field>
      <Field label="Tiempos por compás"><select value={meter} onChange={event => setMeter(Number(event.target.value))}>
        <option value={4}>4/4</option><option value={3}>3/4</option><option value={2}>2/4</option>
      </select></Field>
    </div>
    <audio ref={player} src={url} controls preload="metadata" aria-label="Audio para comprobar el tempo"
      onLoadedMetadata={event => setDuration(event.currentTarget.duration)} />
    <div className="row">
      <Field label={"Volumen beat · " + trackVolume + "%"}><input type="range" min={0} max={100} value={trackVolume}
        onChange={event => setTrackVolume(Number(event.target.value))} /></Field>
      <Field label={"Volumen metrónomo · " + clickVolume + "%"}><input type="range" min={0} max={100} value={clickVolume}
        onChange={event => setClickVolume(Number(event.target.value))} /></Field>
    </div>
    <div className="actions">
      <button type="button" aria-pressed={enabled} disabled={!tempo && !enabled} onClick={() => void toggle()}>
        Metrónomo {enabled ? "activado" : "apagado"}
      </button>
      <button type="button" onClick={() => { if (player.current) setMarker(player.current.currentTime); }}>Marcar inicio de compás</button>
      <button type="button" disabled={!tempo} onClick={() => { if (tempo) confirm(tempo); }}>Usar este BPM</button>
    </div>
    <div className="actions">
      <button type="button" onClick={() => setMarker(Math.max(audioStart, start - 0.01))}>−10 ms</button>
      <button type="button" onClick={() => setMarker(start + 0.01)}>+10 ms</button>
      {marker != null && <button type="button" onClick={() => setMarker(undefined)}>Restablecer alineación</button>}
    </div>
    <p>Marca {marker != null ? "manual" : suggestedStart != null && meter === 4 ? "estimada" : "inicial"} a {start.toFixed(3)} s{bars !== null && " · " + bars.toFixed(1) + " compases desde esa marca"}.</p>
    <small>Reproduce aquí para comparar el beat con los clics. El primer tiempo suena más agudo.</small>
    {audioStart >= 0.02 && <small>Entrada audible a {audioStart.toFixed(3)} s.</small>}
    {message && <p role="alert">{message}</p>}
  </details>;
}
