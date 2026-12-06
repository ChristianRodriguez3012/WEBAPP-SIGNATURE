"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { basename, download, media, request, textFile } from "../lib/client-media";
import { emptyFields, transcriptionLabels, type Fields } from "../lib/fields";
import { cleanLrc, formatMark, hasLineTime, lyricLanguages, parseLyrics } from "../lib/lyrics";
import { MiB, type defaults } from "../lib/limits";
import { CodeFields, Field, FilePicker, Panel, Status, useBlobUrl, useJob } from "./common";
import { usePlayback } from "./playback-context";
import { GeminiSetup } from "./studio-ui";

export function Takenote({ limits, geminiReady, localMedia }: { limits: typeof defaults; geminiReady: boolean; localMedia: boolean }) {
  const playback = usePlayback();
  const [audio, setAudio] = useState<File>();
  const [duration, setDuration] = useState(0);
  const [values, setValues] = useState(() => emptyFields(transcriptionLabels));
  const [consent, setConsent] = useState(false);
  const [precision, setPrecision] = useState("line");
  const [language, setLanguage] = useState("auto");
  const [mode, setMode] = useState<"lyrics" | "edit" | "notes">("lyrics");
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [copyState, setCopyState] = useState("");
  const player = useRef<HTMLAudioElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const job = useJob();
  const audioUrl = useBlobUrl(audio);
  const name = audio ? basename(audio.name) : "letra";
  const lines = useMemo(() => parseLyrics(values.lrc, values.lyrics), [values.lrc, values.lyrics]);
  const active = lines.reduce((found, line, index) => line.time !== null && line.time <= time ? index : found, -1);

  useEffect(() => {
    const line = activeRef.current;
    const viewport = stage.current;
    if (!line || !viewport) return;
    const top = line.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    viewport.scrollTo({ top: Math.max(0, top - viewport.clientHeight * 0.34), behavior: reduced ? "instant" : "smooth" });
  }, [active, mode]);

  useEffect(() => {
    if (!playing) return;
    let animation = 0;
    let last = 0;
    function track(now: number) {
      if (player.current && now - last >= 33) {
        last = now;
        setTime(player.current.currentTime);
      }
      animation = requestAnimationFrame(track);
    }
    animation = requestAnimationFrame(track);
    return () => cancelAnimationFrame(animation);
  }, [playing]);

  function changeAudio(file: File, seconds?: number) {
    setAudio(file);
    setDuration(seconds ?? 0);
    setConsent(false);
    setTime(0);
    setPlaying(false);
  }

  async function transcribe() {
    if (!audio || !consent) throw new Error("Selecciona un audio y autoriza el envío.");
    const form = new FormData();
    if (audio.size > limits.transcription * MiB) {
      if (localMedia) {
        const compact = await (await media("prepare", audio)).blob();
        form.set("audio", compact, "voz.mp3");
      } else {
        const { prepareBrowserTranscription } = await import("../lib/browser-transcription");
        const compact = await prepareBrowserTranscription(audio, duration, limits.transcription * MiB);
        form.set("audio", compact, "voz.wav");
      }
    } else form.set("audio", audio);
    form.set("consent", "yes");
    form.set("language", language);
    form.set("precision", precision);
    const result: { values: Fields; notice: string } = await (await request("ai", form)).json();
    if (result.values.lyrics.trim()) {
      setValues(result.values);
      setMode("lyrics");
    } else {
      setValues(previous => ({ ...previous, language: previous.language || result.values.language,
        notes: [previous.notes, result.values.notes].filter(Boolean).join("\n") }));
    }
    return result.notice || "Letra lista. Puedes ajustar las marcas de Gemini en el editor.";
  }

  return <div className="takenote-layout">
    <div className="stack">
      <Panel title="Transcribir un audio">
        <FilePicker label="Seleccionar audio" kind="audio" limit={limits.audio} durationLimit={limits.duration} file={audio} disabled={job.busy} onFile={changeAudio} />
        {audioUrl && <div className="transport">
          <audio src={audioUrl} controls ref={player} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
            onSeeking={() => playback?.pauseMonitor()} onSeeked={event => setTime(event.currentTarget.currentTime)} />
          <span className="timecode">{formatMark(time)}</span>
        </div>}
        <Field label="Idioma de la letra"><select disabled={job.busy} value={language} onChange={event => setLanguage(event.target.value)}>
          {Object.entries(lyricLanguages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></Field>
        {geminiReady ? <>
          <Field label="Sincronización"><select disabled={job.busy} value={precision} onChange={event => setPrecision(event.target.value)}>
            <option value="line">Por línea · menos marcas</option><option value="word">Por palabra · más detalle</option>
          </select></Field>
          <label className="check"><input type="checkbox" disabled={job.busy || !audio} checked={consent} onChange={event => setConsent(event.target.checked)} />
            Autorizo enviar a Gemini el audio de transcripción{audio && audio.size > limits.transcription * MiB ? " como copia ligera creada en mi equipo" : ""}.</label>
          <button className="primary" disabled={job.busy || !audio || !consent}
            onClick={() => job.run("Preparando audio y marcas de tiempo…", transcribe)}>Transcribir</button>
        </> : <GeminiSetup />}
        <Status {...job} />
      </Panel>
    </div>
    <section className="panel lyric-room" aria-label="Letra sincronizada">
      <header className="lyric-toolbar">
        <div className="segmented" aria-label="Vista de la letra">
          {([["lyrics", "Reproductor"], ["edit", "Editar letra"], ["notes", "Observaciones"]] as const).map(([key, label]) =>
            <button key={key} type="button" aria-pressed={mode === key} onClick={() => { playback?.pauseMonitor(); setMode(key); }}>{label}</button>)}
        </div>
        <button className="quiet" disabled={!values.lyrics.trim() && !values.lrc.trim()} onClick={async () => {
          try {
            await navigator.clipboard.writeText(Object.entries(transcriptionLabels).filter(([key]) => values[key]?.trim())
              .map(([key, label]) => label + "\n" + values[key]).join("\n\n"));
            setCopyState("Copiado");
          } catch { setCopyState("Abre Editar letra para copiar manualmente."); }
        }}>Copiar todo</button>
        <span role="status" className="copy-feedback">{copyState}</span>
      </header>
      <div className={mode === "edit" ? "lyric-body with-editor" : "lyric-body"}>
      {mode !== "notes" && <div className="lyric-stage" ref={stage}>
        {lines.length ? lines.map((line, index) => {
          const current = index === active;
          return <button key={index} ref={current ? activeRef : undefined}
            className={"lyric-line" + (current ? " current" : "") + (line.time === null ? " untimed" : "")}
            aria-current={current ? "true" : undefined}
            onClick={() => { if (player.current && line.time !== null) { playback?.pauseMonitor(); player.current.currentTime = line.time; setTime(line.time); } }}>
            {line.words.map((word, position) => <span key={position}
              className={current && word.time !== null && word.time <= time ? "spoken" : ""}>{word.text}</span>)}
          </button>;
        }) : <div className="lyric-empty">
          <h2>Letra sincronizada</h2>
          <p>Carga un audio o pega la letra para empezar.</p>
          <button onClick={() => { playback?.pauseMonitor(); setMode("edit"); }}>Pegar letra</button>
        </div>}
      </div>}
      {mode === "edit" && <div className="lyric-editor">
        <CodeFields labels={{ lyrics: "Letra", lrc: "Tiempos y palabras" }} values={values} update={setValues} readOnly={job.busy} />
        <div className="actions"><button disabled={job.busy} onClick={() => setValues(previous => ({
          ...previous, lrc: previous.lrc + (previous.lrc ? "\n" : "") + "[" + formatMark(time) + "]",
        }))}>Añadir marca a {formatMark(time)}</button></div>
        <p>Usa [mm:ss.xx] para una línea y &lt;mm:ss.xx&gt; delante de una palabra. Puedes abrir el reproductor para revisar los cambios.</p>
      </div>}
      {mode === "notes" && <div className="lyric-editor">
        <CodeFields labels={{ language: "Idioma detectado", notes: "Observaciones" }} values={values} update={setValues} readOnly={job.busy} />
        <p>Las marcas de Gemini son aproximadas y se pueden corregir.</p>
      </div>}
      </div>
      <footer className="lyric-footer">
        <button disabled={!values.lyrics.trim()} onClick={() => download(textFile(values.lyrics), name + ".txt")}>TXT ↓</button>
        <button disabled={!values.lrc.trim() || job.busy} onClick={() => job.run("Validando marcas…", () => {
          const lines = values.lrc.split("\n").filter(line => line.trim());
          if (lines.some(line => !hasLineTime(line))) throw new Error("Añade una marca [mm:ss.xx] al inicio de cada línea.");
          download(textFile(cleanLrc(values.lrc)), name + ".lrc");
        })}>LRC ↓</button>
        <button disabled={!/<\d{2,}:/.test(values.lrc) || job.busy} onClick={() => download(textFile(values.lrc), name + "-palabras.lrc")}>LRC por palabra ↓</button>
      </footer>
    </section>
  </div>;
}
