"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { basename, download, request, textFile } from "../lib/client-media";
import { emptyFields, transcriptionLabels, type Fields } from "../lib/fields";
import { cleanLrc, formatMark, hasLineTime, lyricLanguages, parseLyrics } from "../lib/lyrics";
import { type defaults } from "../lib/limits";
import { CodeFields, Field, FilePicker, Panel, Status, useBlobUrl, useJob } from "./common";
import { usePlayback } from "./playback-context";
import type { LocalTranscription } from "../lib/takenote/transcription";

export function Takenote({ limits, localMedia }: { limits: typeof defaults; localMedia: boolean }) {
  const playback = usePlayback();
  const [audio, setAudio] = useState<File>();
  const [values, setValues] = useState(() => emptyFields(transcriptionLabels));
  const [transcription, setTranscription] = useState<LocalTranscription>();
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

  function changeAudio(file: File) {
    setAudio(file);
    setTranscription(undefined);
    setValues(emptyFields(transcriptionLabels));
    setTime(0);
    setPlaying(false);
  }

  async function transcribe() {
    if (!audio) throw new Error("Selecciona un audio.");
    const form = new FormData();
    form.set("audio", audio);
    form.set("language", language);
    const result: LocalTranscription = await (await request("takenote", form)).json();
    if (!result.lines.length) return "El motor local no encontró palabras en este audio.";
    setTranscription(result);
    setValues({
      language: result.language,
      lyrics: result.lines.map(line => line.words.map(word => word.text).join(" ")).join("\n"),
      lrc: result.lines.map(({ words }) => "[" + formatMark(words[0].start) + "]" +
        words.map(word => "<" + formatMark(word.start) + ">" + word.text).join(" ")).join("\n"),
      notes: "",
    });
    setMode("lyrics");
    return "Letra lista · " + (result.device === "cuda" ? "GPU" : "CPU");
  }

  return <div className="takenote-layout">
    <div className="stack">
      <Panel title="Transcribir un audio">
        <FilePicker label="Seleccionar audio" kind="audio" limit={localMedia ? 4095 : limits.audio} file={audio} disabled={job.busy} onFile={changeAudio} />
        {audioUrl && <div className="transport">
          <audio src={audioUrl} controls ref={player} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
            onSeeking={() => playback?.pauseMonitor()} onSeeked={event => setTime(event.currentTarget.currentTime)} />
          <span className="timecode">{formatMark(time)}</span>
        </div>}
        <Field label="Idioma de la letra"><select disabled={job.busy} value={language} onChange={event => setLanguage(event.target.value)}>
          {Object.entries(lyricLanguages).filter(([key]) => ["auto", "es", "en"].includes(key)).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></Field>
        {localMedia ? <>
          <p>Por ahora, selecciona una pista vocal aislada para transcribirla en tu equipo.</p>
          <button className="primary" disabled={job.busy || !audio}
            onClick={() => job.run("Transcribiendo con Faster-Whisper…", transcribe)}>Transcribir en local</button>
        </> : <p>Abre SIGNATURE en tu equipo para transcribir. Puedes editar una letra aquí.</p>}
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
        {transcription && <p>{transcription.lines.reduce((total, line) => total + line.words.length, 0)} palabras detectadas. Las marcas iniciales se pueden corregir en el editor.</p>}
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
