"use client";

import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { basename, fileCheck } from "../lib/client-media";
import { useBlobUrl } from "./common";

const icons = {
  pulse: "M3 12h4l2-6 4 12 3-9 2 3h3",
  folder: "M3 7h6l2 2h10v10H3z M3 7V5h6l2 2h8v2",
  play: "M9 5l12 7-12 7z",
  pause: "M8 6v12m8-12v12",
  volume: "M4 9h4l5-4v14l-5-4H4z M16 9a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10",
  muted: "M4 9h4l5-4v14l-5-4H4z M17 10l4 4m0-4-4 4",
};

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill={name === "play" ? "currentColor" : "none"}
    stroke="currentColor" strokeWidth={name === "pause" ? 2.8 : 1.7} strokeLinecap="round" strokeLinejoin="round">
    <path d={icons[name]} />
  </svg>;
}

function clock(value: number) {
  const seconds = Math.floor(value);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function Spectrum({ analyser, playing }: { analyser: AnalyserNode | null; playing: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const bins = new Uint8Array(analyser?.frequencyBinCount ?? 0);
    const bars = 30;
    const binWidth = analyser ? analyser.context.sampleRate / analyser.fftSize : 1;
    const width = canvas.width / bars;
    const color = getComputedStyle(canvas).color;
    const ranges = Array.from({ length: bars }, (_, band) => {
      const low = Math.floor(45 * (15000 / 45) ** (band / bars) / binWidth);
      const next = Math.floor(45 * (15000 / 45) ** ((band + 1) / bars) / binWidth);
      return { low, high: Math.min(bins.length, Math.max(low + 1, next)) };
    });
    let frame = 0;
    const draw = () => {
      const live = analyser && playing && !motion.matches;
      if (live) analyser.getByteFrequencyData(bins);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = color;
      for (let band = 0; band < bars; band++) {
        const { low, high } = ranges[band];
        let peak = 0;
        if (live) {
          for (let index = low; index < high; index++) peak = Math.max(peak, bins[index]);
        }
        const height = 2 + (canvas.height - 2) * peak / 255;
        ctx.globalAlpha = 0.28 + 0.72 * peak / 255;
        ctx.fillRect(band * width, canvas.height - height, width - 2, height);
      }
      if (live) frame = requestAnimationFrame(draw);
    };
    function refresh() {
      cancelAnimationFrame(frame);
      draw();
    }
    refresh();
    motion.addEventListener("change", refresh);
    return () => { motion.removeEventListener("change", refresh); cancelAnimationFrame(frame); };
  }, [analyser, playing]);

  return <canvas className="audio-spectrum" ref={canvasRef} width={180} height={32}
    role="img" aria-label="Espectro de frecuencias del audio en reproducción" />;
}

export function AudioDock({ track, player, audioLimit, selectAudio }: {
  track?: File; player: RefObject<HTMLAudioElement | null>; audioLimit: number; selectAudio: (file: File) => void;
}) {
  const src = useBlobUrl(track);
  const open = useRef<HTMLInputElement>(null);
  const context = useRef<AudioContext>(null);
  const analysis = useRef<AnalyserNode>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => { void context.current?.close().catch(() => {}); }, []);

  function prepareSpectrum(audio: HTMLAudioElement) {
    if (!window.AudioContext) return;
    try {
      const audioContext = context.current ??= new AudioContext();
      void audioContext.resume().then(() => {
        if (analysis.current || player.current !== audio) return;
        const node = audioContext.createAnalyser();
        node.fftSize = 2048;
        node.smoothingTimeConstant = 0.76;
        const source = audioContext.createMediaElementSource(audio);
        source.connect(node);
        node.connect(audioContext.destination);
        analysis.current = node;
        setAnalyser(node);
      }).catch(() => {});
    } catch {
      // File playback remains available if the browser cannot start Web Audio.
    }
  }

  function toggle() {
    const audio = player.current;
    if (!audio || !src) return;
    if (!audio.paused) { audio.pause(); return; }
    prepareSpectrum(audio);
    void audio.play().catch(reason => {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      setError("El navegador no pudo reproducir este archivo.");
    });
  }

  return <section className="audio-dock" aria-label="Reproductor local">
    <audio className="dock-media" ref={player} src={src || undefined} preload="metadata"
      onLoadStart={() => { setDuration(0); setTime(0); setError(""); }}
      onLoadedMetadata={event => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
      onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
      onPlay={() => { setPlaying(true); setError(""); }} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
      onError={() => { if (src) setError("El navegador no pudo leer este audio. Prueba con MP3 o WAV PCM."); }} />
    <div className="dock-track">
      <span className="dock-track-icon"><Icon name="pulse" /></span>
      <div className="dock-track-info">
        <strong title={track?.name}>{track ? basename(track.name) : "Reproductor local"}</strong>
        <small title={error || undefined} role="status">{error || (track ? "Audio local" : "Abre un WAV o MP3")}</small>
      </div>
      <button className="dock-open" type="button" title="Abrir audio local" aria-label="Abrir audio local" onClick={() => open.current?.click()}>
        <Icon name="folder" />
      </button>
      <input ref={open} hidden aria-label="Archivo del reproductor local" type="file" accept=".wav,.mp3" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (!file) return;
        try {
          fileCheck(file, /\.(wav|mp3)$/i, audioLimit);
          setError("");
          selectAudio(file);
        } catch (reason) { setError((reason as Error).message); }
      }} />
    </div>
    <div className="dock-controls">
      <button className="dock-play" type="button" disabled={!src} onClick={toggle}
        aria-label={playing ? "Pausar audio local" : "Reproducir audio local"}><Icon name={playing ? "pause" : "play"} /></button>
      <div className="dock-timeline">
        <time>{clock(time)}</time>
        <input type="range" aria-label="Posición del audio local" aria-valuetext={clock(time) + " de " + clock(duration)}
          style={{ "--played": duration ? Math.min(100, time / duration * 100) + "%" : "0%" } as CSSProperties}
          min={0} max={duration || 1} step={0.01} disabled={!duration} value={duration ? Math.min(time, duration) : 0}
          onChange={event => { if (player.current) { player.current.currentTime = Number(event.currentTarget.value); setTime(player.current.currentTime); } }} />
        <time>{clock(duration)}</time>
      </div>
    </div>
    <div className="dock-output">
      <Spectrum analyser={analyser} playing={playing} />
      <div className="dock-volume">
        <button type="button" title={muted ? "Activar sonido" : "Silenciar"} aria-label={muted ? "Activar sonido" : "Silenciar"}
          onClick={() => { if (player.current) { player.current.muted = !muted; setMuted(!muted); } }}>
          <Icon name={muted || volume === 0 ? "muted" : "volume"} />
        </button>
        <input type="range" aria-label="Volumen del reproductor local" style={{ "--played": (muted ? 0 : volume * 100) + "%" } as CSSProperties}
          min={0} max={1} step={0.01} value={muted ? 0 : volume}
          onChange={event => { if (player.current) {
            const next = Number(event.currentTarget.value);
            player.current.muted = false;
            player.current.volume = next;
            setMuted(false);
            setVolume(next);
          } }} />
      </div>
    </div>
  </section>;
}
