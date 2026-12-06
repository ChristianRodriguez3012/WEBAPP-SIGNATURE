"use client";

import { useEffect, useRef, useState } from "react";
import { Field, useBlobUrl } from "./common";

export function KeyscanMetronome({ file, bpm, suggestedStart, confirm }: {
  file: File; bpm: number | null; suggestedStart?: number; confirm: (value: number) => void;
}) {
  const url = useBlobUrl(file);
  const player = useRef<HTMLAudioElement>(null);
  const audioContext = useRef<AudioContext | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [input, setInput] = useState("");
  const [marker, setMarker] = useState<number>();
  const [meter, setMeter] = useState(4);
  const [duration, setDuration] = useState(0);
  const [message, setMessage] = useState("");
  const customBpm = Number(input.trim().replace(",", "."));
  const valid = Number.isFinite(customBpm) && customBpm >= 20 && customBpm <= 400;
  const tempo = input.trim() ? valid ? customBpm : null : bpm;
  const start = marker ?? (meter === 4 ? suggestedStart : undefined) ?? 0;

  useEffect(() => () => {
    void audioContext.current?.close();
    audioContext.current = null;
  }, []);

  useEffect(() => {
    const media = player.current;
    const context = audioContext.current;
    if (!media || !context || !enabled || !tempo) return;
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
      if (!media || !context || context.state !== "running" || media.paused || media.ended ||
          media.seeking || buffering || media.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return;
      const position = media.currentTime;
      if (position === 0) return;
      const index = Math.max(last + 1, Math.ceil((position - start - 0.012) / interval));
      const delay = (start + index * interval - position) / media.playbackRate;
      if (delay > 0.09 || start + index * interval >= media.duration) return;

      const at = context.currentTime + Math.max(0, delay);
      const click = context.createOscillator();
      const gain = context.createGain();
      click.frequency.value = index % meter === 0 ? 1500 : 1000;
      gain.gain.setValueAtTime(index % meter === 0 ? 0.22 : 0.13, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.035);
      click.connect(gain).connect(context.destination);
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
  }, [enabled, tempo, meter, start, url]);

  async function toggle() {
    if (enabled) { setEnabled(false); return; }
    try {
      const context = audioContext.current ?? new AudioContext();
      audioContext.current = context;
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
      <Field label="BPM para probar"><input inputMode="decimal" placeholder={bpm == null ? "Ej. 138" : String(bpm)}
        value={input} onChange={event => setInput(event.target.value)} /></Field>
      <Field label="Tiempos por compás"><select value={meter} onChange={event => setMeter(Number(event.target.value))}>
        <option value={4}>4/4</option><option value={3}>3/4</option><option value={2}>2/4</option>
      </select></Field>
    </div>
    <audio ref={player} src={url} controls preload="metadata" aria-label="Audio para comprobar el tempo"
      onLoadedMetadata={event => setDuration(event.currentTarget.duration)} />
    <div className="actions">
      <button type="button" aria-pressed={enabled} disabled={!tempo && !enabled} onClick={() => void toggle()}>
        Metrónomo {enabled ? "activado" : "apagado"}
      </button>
      <button type="button" onClick={() => { if (player.current) setMarker(player.current.currentTime); }}>Marcar inicio de compás</button>
      <button type="button" disabled={!tempo} onClick={() => { if (tempo) confirm(tempo); }}>Usar este BPM</button>
    </div>
    <div className="actions">
      <button type="button" onClick={() => setMarker(Math.max(0, start - 0.01))}>−10 ms</button>
      <button type="button" onClick={() => setMarker(start + 0.01)}>+10 ms</button>
      {marker != null && <button type="button" onClick={() => setMarker(undefined)}>Restablecer alineación</button>}
    </div>
    <p>Marca {marker != null ? "manual" : suggestedStart != null && meter === 4 ? "estimada" : "inicial"} a {start.toFixed(3)} s{bars !== null && " · " + bars.toFixed(1) + " compases desde esa marca"}.</p>
    <small>Reproduce aquí para comparar el beat con los clics. El primer tiempo suena más agudo.</small>
    {input.trim() && !valid && <p role="status">Introduce un BPM entre 20 y 400.</p>}
    {message && <p role="alert">{message}</p>}
  </details>;
}
