"use client";

import type { CSSProperties } from "react";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { basename, download, request, textFile } from "../lib/client-media";
import { emptyFields, transcriptionLabels, type Fields } from "../lib/fields";
import { formatMark, lyricLanguages, parseLyrics, replaceLyricWord, timedLyricRows } from "../lib/lyrics";
import { type defaults } from "../lib/limits";
import { CodeFields, Field, FilePicker, Status, useBlobUrl, useJob } from "./common";
import { TakenoteStemAudio } from "./takenote-stem-audio";
import { TakenoteTimeline, type TimeRange } from "./takenote-timeline";
import { usePlayback } from "./playback-context";
import { exportFilename, exportFormats, exportLyrics, exportLyricsZip, type ExportFormat, type ExportProject } from "../lib/takenote/exports";
import { coverHue } from "../lib/takenote/cover-color";
import { confidenceBand, confidenceBands, type ConfidenceBand } from "../lib/takenote/confidence";
import { compareReference, type ReferenceMatch } from "../lib/takenote/reference";
import { lyricHistory, lyricHistoryReducer } from "../lib/takenote/history";
import { draftKey, readDraft, sameDraftAudio, type DraftAudio, type TakenoteDraft } from "../lib/takenote/draft";
import { isVocalTrack, multitrackSlots, readLyricTracks, trackLabels, type VocalTrack } from "../lib/takenote/tracks";
import { readWordEnds, wordEndKey } from "../lib/takenote/word-ends";
import type { LocalTranscription, TranscriptionLanguage } from "../lib/takenote/transcription";

export function Takenote({ limits, localMedia }: { limits: typeof defaults; localMedia: boolean }) {
  const playback = usePlayback();
  const [audio, setAudio] = useState<File>();
  const [extraTracks, setExtraTracks] = useState<Partial<Record<Exclude<typeof multitrackSlots[number], "lead-1">, { file: File; duration: number }>>>({});
  const [vocalDuration, setVocalDuration] = useState(0);
  const [inputMode, setInputMode] = useState<"full-mix" | "multitrack">("multitrack");
  const [exportLayers, setExportLayers] = useState<"all" | "leads" | "separate">("all");
  const [metadata, setMetadata] = useState<{ file: File; title?: string; artist?: string; cover?: Blob }>();
  const [history, dispatch] = useReducer(lyricHistoryReducer, undefined, () => lyricHistory(emptyFields(transcriptionLabels)));
  const { values, versions } = history;
  const [transcription, setTranscription] = useState<LocalTranscription>();
  const [language, setLanguage] = useState<TranscriptionLanguage>("auto");
  const [source, setSource] = useState<DraftAudio>();
  const [draftReady, setDraftReady] = useState(false);
  const [draftStatus, setDraftStatus] = useState("");
  const [mode, setMode] = useState<"lyrics" | "edit" | "notes" | "timeline">("lyrics");
  const [time, setTime] = useState(0);
  const [showConfidence, setShowConfidence] = useState(false);
  const [confidenceFilters, setConfidenceFilters] = useState<ConfidenceBand[]>(() => confidenceBands.map(band => band.id));
  const [loop, setLoop] = useState<TimeRange>();
  const [playing, setPlaying] = useState(false);
  const [copyState, setCopyState] = useState("");
  const [editorTrack, setEditorTrack] = useState<VocalTrack | "all">("all");
  const [wordEditError, setWordEditError] = useState("");
  const [wordEdit, setWordEdit] = useState<{ line: number; word: number; original: string; text: string }>();
  const [reference, setReference] = useState("");
  const [matches, setMatches] = useState<ReferenceMatch[]>();
  const [review, setReview] = useState("");
  const [zipFormats, setZipFormats] = useState<readonly ExportFormat[]>(exportFormats);
  const player = useRef<HTMLAudioElement>(null);
  const stemPlayers = useRef(new Map<string, HTMLAudioElement>());
  const activeRef = useRef<HTMLButtonElement>(null);
  const [sourceEditorOpen, setSourceEditorOpen] = useState(false);
  const [largeArtwork, setLargeArtwork] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const job = useJob();
  const channels = useMemo(() => [
    ...(audio ? [{ id: "lead-1", file: audio, duration: vocalDuration }] : []),
    ...Object.entries(inputMode === "multitrack" ? extraTracks : {}).flatMap(([id, track]) => track ? [{ id, ...track }] : []),
  ], [audio, extraTracks, inputMode, vocalDuration]);
  const master = channels.reduce<typeof channels[number] | undefined>((longest, channel) =>
    !longest || channel.duration > longest.duration ? channel : longest, undefined);
  const duration = master?.duration ?? 0;
  const audioUrl = useBlobUrl(master?.file);
  const facts = metadata?.file === audio ? metadata : undefined;
  const coverUrl = useBlobUrl(facts?.cover);
  const [coverColor, setCoverColor] = useState<{ url: string; hue: number }>();
  useEffect(() => {
    if (!coverUrl) return;
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 24;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.drawImage(image, 0, 0, 24, 24);
      const hue = coverHue(context.getImageData(0, 0, 24, 24).data);
      if (hue !== undefined) setCoverColor({ url: coverUrl, hue });
    };
    image.src = coverUrl;
    return () => { image.onload = null; };
  }, [coverUrl]);

  const name = source ? basename(source.name) : "letra";

  useEffect(() => {
    if (!audio) return;
    let current = true;
    void import("music-metadata").then(async ({ parseBlob, selectCover }) => {
      const { common } = await parseBlob(audio);
      const picture = selectCover(common.picture);
      const cover = picture && /^(image\/jpeg|image\/png|image\/webp)$/i.test(picture.format)
        ? new Blob([new Uint8Array(picture.data)], { type: picture.format }) : undefined;
      if (current) setMetadata({ file: audio, title: common.title, artist: common.artist, cover });
    }).catch(() => { if (current) setMetadata(undefined); });
    return () => { current = false; };
  }, [audio]);
  const lines = useMemo(() => parseLyrics(values.lrc, values.lyrics), [values.lrc, values.lyrics]);
  const lyricRows = useMemo(() => timedLyricRows(values.lrc), [values.lrc]);
  const lyricTracks = useMemo(() => readLyricTracks(values.lyricTracks), [values.lyricTracks]);
  const wordEnds = useMemo(() => readWordEnds(values.wordEnds), [values.wordEnds]);
  const exportProject: ExportProject = useMemo(() => {
    const original = new Map<string, NonNullable<LocalTranscription["lines"][number]["words"]>[]>();
    for (const line of transcription?.lines ?? []) {
      const key = formatMark(line.words[0].start);
      const group = original.get(key) ?? [];
      group.push(line.words);
      original.set(key, group);
    }
    const sources = lines.map((line, index) => {
      const candidates = line.time === null ? undefined : original.get(formatMark(line.time + 0.000001));
      const assigned = lyricTracks[lyricRows[index]?.row];
      const source = assigned ? candidates?.find(words => words[0]?.trackId === assigned) :
        candidates?.length === 1 ? candidates[0] : candidates?.find(words =>
          words.map(word => word.text).join(" ") === line.words.map(word => word.text).join("").trim());
      const detected = source?.[0]?.trackId;
      const track = assigned ?? (isVocalTrack(detected) ? detected : "lead-1");
      return { source, track };
    });
    const nextStart = new Map<VocalTrack, number>();
    const fallbackEnds = lines.map(() => duration || undefined);
    for (let index = lines.length - 1; index >= 0; index--) {
      const { track } = sources[index];
      fallbackEnds[index] = nextStart.get(track) ?? fallbackEnds[index];
      const start = lines[index].time;
      if (start !== null) nextStart.set(track, start);
    }
    return {
      name, language: values.language, title: facts?.title, artist: facts?.artist,
      lines: lines.map((line, index) => {
        const { source, track } = sources[index];
        const inferredEnd = fallbackEnds[index];
        const end = source?.at(-1)?.end ?? (Number.isFinite(inferredEnd) ? inferredEnd : undefined);
        const words = line.words.flatMap((word, position) => {
          if (word.time === null) return [];
          const match = source?.find(item => formatMark(item.start) === formatMark(word.time! + 0.000001));
          const next = line.words[position + 1]?.time ?? end;
          const naturalEnd = match && formatMark(match.start) === formatMark(word.time + 0.000001) ? match.end : next;
          const wordEnd = wordEnds[wordEndKey(index, position, word.time, word.text)] ?? naturalEnd;
          return wordEnd !== undefined && wordEnd >= word.time
            ? [{ text: word.text.trim(), start: word.time, end: wordEnd }] : [];
        });
        return {
          track, start: line.time ?? undefined,
          end: words.at(-1)?.end ?? end, words,
          text: line.words.map(word => word.text).join("").trim(),
        };
      }),
    };
  }, [duration, facts, lines, lyricRows, lyricTracks, name, transcription, values.language, wordEnds]);
  const editorTracks = [...new Set(exportProject.lines.map(line => line.track))];
  const visibleTrack = editorTrack !== "all" && editorTracks.includes(editorTrack) ? editorTrack : "all";
  function downloadLyrics(format: ExportFormat) {
    return job.run("Preparando exportación…", () => {
      const project = { ...exportProject, lines: format === "txt" && values.lyrics.trim()
        ? values.lyrics.split(/\r?\n/).map(text => ({ track: "lead-1" as const, text })) : exportProject.lines };
      download(textFile(exportLyrics(project, format)), exportFilename(name, format));
    });
  }

  const activeByTrack = new Map<VocalTrack, number>();
  exportProject.lines.forEach((line, index) => {
    if (line.start !== undefined && time >= line.start && (line.end === undefined || time < line.end)) {
      activeByTrack.set(line.track, index);
    }
  });
  const scrollTarget = activeByTrack.get("lead-1") ?? activeByTrack.get("lead-2") ??
    activeByTrack.get("adlib-1") ?? activeByTrack.get("adlib-2");
  const acousticWords = useMemo(() => new Map(transcription?.lines.flatMap(line => line.words.map(word =>
    [word.trackId + ":" + formatMark(word.start), word] as const))), [transcription]);

  function wordConfidence(track: string | undefined, start: number, text: string) {
    const source = acousticWords.get(track + ":" + formatMark(start + 0.000001));
    return confidenceBand(source?.text === text.trim() ? source.confidence : undefined);
  }

  useEffect(() => {
    const line = activeRef.current;
    const viewport = stage.current;
    if (!line || !viewport) return;
    const top = line.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    viewport.scrollTo({ top: Math.max(0, top - viewport.clientHeight * 0.34), behavior: reduced ? "instant" : "smooth" });
  }, [scrollTarget, mode]);

  useEffect(() => {
    if (!playing) return;
    let animation = 0;
    let last = 0;
    function track(now: number) {
      if (player.current && now - last >= 33) {
        last = now;
        if (loop && player.current.currentTime >= loop.end) player.current.currentTime = loop.start;
        for (const stem of stemPlayers.current.values()) {
          const currentTime = player.current.currentTime;
          if (Number.isFinite(stem.duration) && currentTime < stem.duration && Math.abs(stem.currentTime - currentTime) > 0.12) {
            stem.currentTime = currentTime;
            if (stem.paused && !player.current.paused) void stem.play().catch(() => {});
          }
        }
        setTime(player.current.currentTime);
      }
      animation = requestAnimationFrame(track);
    }
    animation = requestAnimationFrame(track);
    return () => cancelAnimationFrame(animation);
  }, [playing, loop]);

  useEffect(() => {
    try {
      const draft = readDraft(localStorage.getItem(draftKey));
      if (draft) {
        setSource(draft.source);
        dispatch({ type: "load", values: draft.values, versions: draft.versions });
        setTranscription(draft.transcription);
        setReference(draft.reference);
        setLanguage(draft.language);
      }
      setDraftReady(true);
    } catch {
      setDraftStatus("No se pudo recuperar el borrador local.");
    }
  }, []);

  useEffect(() => {
    if (!draftReady) return;
    try {
      if (source || reference || Object.values(values).some(value => value.trim())) {
        const draft: TakenoteDraft = { version: 1, source, values, versions, transcription, reference, language };
        localStorage.setItem(draftKey, JSON.stringify(draft));
        setDraftStatus("Borrador guardado en este navegador");
      } else {
        localStorage.removeItem(draftKey);
        setDraftStatus("");
      }
    } catch {
      setDraftStatus("No se pudo guardar el borrador. Exporta la letra para conservarla.");
    }
  }, [draftReady, source, values, versions, transcription, reference, language]);

  function changeAudio(file: File, seconds?: number) {
    const isNew = source && !sameDraftAudio(source, file);
    if (isNew && (reference || Object.values(values).some(value => value.trim())) &&
      !window.confirm("¿Reemplazar el borrador actual? Exporta la letra primero si quieres conservarla.")) return;
    setAudio(file);
    setSource({ name: file.name, size: file.size, lastModified: file.lastModified });
    setVocalDuration(seconds ?? 0);
    if (isNew) {
      setTranscription(undefined);
      setExtraTracks({});
      dispatch({ type: "load", values: emptyFields(transcriptionLabels) });
      setReference("");
      setMatches(undefined);
      setReview("");
    }
    setTime(0);
    setLoop(undefined);
    setPlaying(false);
  }

  async function transcribe() {
    if (!audio) throw new Error("Selecciona un audio.");
    const form = new FormData();
    form.set("audio", audio);
    form.set("mode", inputMode);
    for (const [track, file] of Object.entries(inputMode === "multitrack" ? extraTracks : {})) {
      if (file) form.set(track, file.file);
    }
    form.set("language", language);
    const result: LocalTranscription = await (await request("takenote", form)).json();
    if (!result.lines.length) return "El motor local no encontró palabras en este audio.";
    setTranscription(result);
    setMatches(undefined); setReview("");
    dispatch({ type: "transcription", values: {
      language: result.language,
      lyrics: result.lines.map(line => line.words.map(word => word.text).join(" ")).join("\n"),
      lrc: result.lines.map(({ words }) => "[" + formatMark(words[0].start) + "]" +
        words.map(word => "<" + formatMark(word.start) + ">" + word.text).join(" ")).join("\n"),
      notes: "",
      lyricTracks: JSON.stringify(result.lines.map(line => line.words[0].trackId)),
    } });
    setMode("lyrics");
    return "Letra lista · " + (result.device === "cuda" ? "GPU" : "CPU");
  }

  function synchronizeStems(playingNow: boolean) {
    const masterPlayer = player.current;
    if (!masterPlayer) return;
    for (const stem of stemPlayers.current.values()) {
      const time = masterPlayer.currentTime;
      if (Number.isFinite(stem.duration) && time < stem.duration) {
        stem.currentTime = time;
        stem.volume = masterPlayer.volume;
        stem.muted = masterPlayer.muted;
        if (playingNow) void stem.play().catch(() => {});
        else stem.pause();
      } else stem.pause();
    }
    setPlaying(playingNow);
  }

  function editValues(next: Fields, groupTyping = true) {
    if (next.lrc !== values.lrc) {
      const oldRows = values.lrc.split(/\r?\n/);
      const newRows = next.lrc.split(/\r?\n/);
      const nextTracks = [...lyricTracks];
      if (!groupTyping || oldRows.length === newRows.length) {
        lyricRows.forEach(({ row }, index) => {
          nextTracks[row] = exportProject.lines[index]?.track;
        });
      } else {
        nextTracks.length = 0;
      }
      next = { ...next, lyricTracks: JSON.stringify(nextTracks) };
    }
    dispatch({ type: "edit", values: next, at: groupTyping ? Date.now() : undefined });
    setMatches(undefined);
    setReview("");
  }

  function saveWord(operation: "replace" | "insert" | "remove" = "replace") {
    if (!wordEdit) return;
    const line = lines[wordEdit.line];
    const word = line?.words[wordEdit.word];
    const text = wordEdit.text.trim();
    if (!word || word.text !== wordEdit.original || (operation !== "remove" && (!text || /[<>]/.test(text)))) return;
    let insertedAt: number | undefined;
    if (operation === "insert" && line.time !== null) {
      const start = word.time ?? line.time;
      const next = line.words.slice(wordEdit.word + 1).find(item => item.time !== null)?.time ??
        exportProject.lines[wordEdit.line]?.end ?? duration;
      if (next - start < 0.002) {
        setWordEditError("No hay espacio entre las marcas. Ajusta los tiempos en el Timeline antes de insertar.");
        return;
      }
      insertedAt = Math.round((start + next) * 500) / 1000;
    }
    const updated = replaceLyricWord(values.lrc, values.lyrics, wordEdit.line, wordEdit.word, text, operation, insertedAt);
    if (!updated) return;
    const ends: Record<string, number> = {};
    const removedLine = operation === "remove" && !line.words.some((item, index) =>
      index !== wordEdit.word && item.text.trim());
    lines.forEach((item, lineIndex) => item.words.forEach((token, position) => {
      if (token.time === null) return;
      const selected = lineIndex === wordEdit.line && position === wordEdit.word;
      if (selected && operation === "remove") return;
      const end = wordEnds[wordEndKey(lineIndex, position, token.time, token.text)];
      if (end === undefined) return;
      const nextLine = removedLine && lineIndex > wordEdit.line ? lineIndex - 1 : lineIndex;
      const nextPosition = lineIndex === wordEdit.line && position > wordEdit.word
        ? position + (operation === "insert" ? 1 : operation === "remove" ? -1 : 0) : position;
      const nextText = selected && operation === "replace" ? text : token.text;
      ends[wordEndKey(nextLine, nextPosition, token.time, nextText)] = end;
    }));
    editValues({ ...values, ...updated, wordEnds: JSON.stringify(ends) }, false);
    setWordEdit(undefined);
    setWordEditError("");
  }


  const immersive = mode === "lyrics" && !!audioUrl;
  const workspaceView = mode === "edit" || mode === "timeline";
  function seekTrack(seconds: number) {
    if (!player.current) return;
    playback?.pauseMonitor();
    player.current.currentTime = Math.max(0, Math.min(duration, seconds));
    setTime(player.current.currentTime);
  }

  return <div className="takenote-layout" data-live={immersive || undefined} data-workspace={workspaceView || undefined} data-cover={!!coverUrl || undefined}
    style={coverUrl ? {
      "--takenote-cover": `url("${coverUrl}")`,
      "--takenote-accent": coverColor?.url === coverUrl ? `hsl(${coverColor.hue} 72% 77%)` : undefined,
    } as CSSProperties : undefined}>
    <div className="stack">
        {audio && (mode === "lyrics" || workspaceView) && <div className="takenote-track" data-large-artwork={largeArtwork || undefined}>
          {coverUrl && (workspaceView ?
            <button type="button" className="takenote-artwork" aria-pressed={largeArtwork}
              aria-label={largeArtwork ? "Reducir portada" : "Ampliar portada"} onClick={() => setLargeArtwork(value => !value)} /> :
            <div className="takenote-artwork" role="img" aria-label="Portada de la canción" />)}
          <strong>{facts?.title || name}</strong>
          {facts?.artist && <span>{facts.artist}</span>}
        </div>}
        {audioUrl && <div className="transport">
          <audio src={audioUrl} controls={!immersive} ref={player} onPlay={() => synchronizeStems(true)} onPause={() => synchronizeStems(false)} onEnded={() => synchronizeStems(false)} onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
            onVolumeChange={event => {
              for (const stem of stemPlayers.current.values()) {
                stem.volume = event.currentTarget.volume;
                stem.muted = event.currentTarget.muted;
              }
            }}
            onSeeking={() => playback?.pauseMonitor()} onSeeked={event => {
              setTime(event.currentTarget.currentTime);
              synchronizeStems(!event.currentTarget.paused);
            }} />
          {channels.filter(channel => channel.id !== master?.id).map(channel =>
            <TakenoteStemAudio key={channel.id} file={channel.file} register={element => {
              if (element) stemPlayers.current.set(channel.id, element);
              else stemPlayers.current.delete(channel.id);
            }} />)}
          {immersive ? <div className="takenote-live-transport">
            <input aria-label="Posición de reproducción" type="range" min={0} max={duration || 0}
              step={0.01} value={Math.min(time, duration)} onChange={event => seekTrack(Number(event.target.value))} />
            <div className="takenote-live-times"><time>{formatMark(time)}</time><time>{formatMark(duration)}</time></div>
            <div className="takenote-live-actions">
              <button type="button" aria-label="Retroceder diez segundos" onClick={() => seekTrack(time - 10)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 6 3 12l8 6V6Zm10 0-8 6 8 6V6Z" /></svg>
              </button>
              <button type="button" className="takenote-live-play" aria-label={playing ? "Pausar" : "Reproducir"} onClick={() => {
                if (!player.current) return;
                if (player.current.paused) void player.current.play().catch(() => {});
                else player.current.pause();
              }}><svg viewBox="0 0 24 24" aria-hidden="true">{playing
                ? <path d="M5 4h5v16H5zm9 0h5v16h-5z" />
                : <path d="M7 4v16l14-8z" />}</svg></button>
              <button type="button" aria-label="Adelantar diez segundos" onClick={() => seekTrack(time + 10)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 6 8 6-8 6V6Zm10 0 8 6-8 6V6Z" /></svg>
              </button>
            </div>
          </div> : <span className="timecode">{formatMark(time)}</span>}
        </div>}
        {workspaceView && <section className="takenote-workspace-controls" aria-label="Capas y confianza">
        {mode === "edit" && editorTracks.length > 1 && <label className="takenote-layer-picker">Capa de edición
          <select value={visibleTrack} onChange={event => {
            const value = event.target.value;
            setEditorTrack(isVocalTrack(value) ? value : "all");
            setWordEdit(undefined);
            setWordEditError("");
          }}>
            <option value="all">Todas las capas</option>
            {editorTracks.map(track => <option key={track} value={track}>{trackLabels[track]}</option>)}
          </select>
        </label>}
        {(mode === "edit" || mode === "timeline") && transcription && <fieldset className="takenote-confidence-filters">
          <legend>Confianza por palabra</legend>
          {confidenceBands.map(band => <label key={band.id} className="check" data-confidence={band.id}>
            <input type="checkbox" checked={confidenceFilters.includes(band.id)} onChange={event => {
              const checked = event.target.checked;
              setConfidenceFilters(previous => checked ? [...previous, band.id] : previous.filter(item => item !== band.id));
            }} />{band.label}
          </label>)}
        </fieldset>}
          {lines.length > 0 && <dl className="takenote-workspace-counts">
            <div><dt>Líneas</dt><dd>{lines.length}</dd></div>
            <div><dt>Marcas de palabra</dt><dd>{lines.reduce((total, line) => total + line.words.filter(word => word.time !== null).length, 0)}</dd></div>
          </dl>}
        </section>}
        <details className="takenote-project-settings" open={(!audio || (!immersive && !workspaceView)) || undefined}>
          <summary>{immersive ? "Archivo y transcripción" : "Transcribir un audio"}</summary>
          <div className="stack">
            {localMedia && <div className="segmented" aria-label="Formato del proyecto">
              <button type="button" disabled={job.busy} aria-pressed={inputMode === "full-mix"}
                onClick={() => setInputMode("full-mix")}>Full Mix</button>
              <button type="button" disabled={job.busy} aria-pressed={inputMode === "multitrack"}
                onClick={() => setInputMode("multitrack")}>Multitrack</button>
            </div>}
            <FilePicker label="Seleccionar audio" kind="audio" limit={localMedia ? 4095 : limits.audio} file={audio} disabled={job.busy} onFile={changeAudio} />
            {source && !audio && <p>Vuelve a seleccionar {source.name} para escuchar el borrador.</p>}
            <Field label="Idioma de la letra"><select disabled={job.busy} value={language} onChange={event => setLanguage(event.target.value as TranscriptionLanguage)}>
              {Object.entries(lyricLanguages).filter(([key]) => ["auto", "es", "en"].includes(key)).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></Field>
            <details>
              <summary>Letra de referencia (opcional)</summary>
              <Field label="Pega la letra o las barras que escribiste">
                <textarea rows={5} maxLength={12000} value={reference} onChange={event => {
                  setReference(event.target.value);
                  setMatches(undefined); setReview("");
                }} />
              </Field>
              <button disabled={job.busy || !reference.trim() || !lines.length} onClick={() => {
                setMatches(compareReference(lines.map(line => line.words.map(word => word.text).join("").trim()), reference));
                setReview("");
                setMode("notes");
              }}>Comparar letra</button>
            </details>
            {localMedia && inputMode === "multitrack" && <details>
              <summary>Multitrack · cargar voces y acompañamiento</summary>
              <p>Selecciona la voz principal arriba. Exporta cada stem desde el segundo cero del proyecto y conserva los silencios. Se recomiendan voces secas.</p>
              {multitrackSlots.filter(slot => slot !== "lead-1").map(slot => <div key={slot}>
                <FilePicker label={trackLabels[slot]} kind="audio" limit={4095} file={extraTracks[slot]?.file} disabled={job.busy}
                  onFile={(file, seconds) => setExtraTracks(previous => ({ ...previous, [slot]: { file, duration: seconds ?? 0 } }))} />
                {extraTracks[slot] && <button type="button" disabled={job.busy}
                  onClick={() => setExtraTracks(previous => ({ ...previous, [slot]: undefined }))}>Quitar {trackLabels[slot]}</button>}
              </div>)}
            </details>}
            {localMedia ? <>
              <p>{inputMode === "full-mix"
                ? "Demucs aislará la voz antes de transcribir. El reproductor conserva la mezcla original."
                : "Selecciona al menos la voz principal. El instrumental se usa para escuchar el proyecto."}</p>
              <button className="primary" disabled={job.busy || !audio}
                onClick={() => job.run(inputMode === "full-mix" ? "Separando la voz y preparando la transcripción…" : "Transcribiendo con Faster-Whisper…", transcribe)}>Transcribir en local</button>
            </> : <p>Abre SIGNATURE en tu equipo para transcribir. Puedes editar una letra aquí.</p>}
            <Status {...job} />
          </div>
        </details>
    </div>
    <section className="panel lyric-room" aria-label="Letra sincronizada">
      <header className="lyric-toolbar">
        <div className="segmented" aria-label="Vista de la letra">
          {([["lyrics", "Live Lyrics"], ["edit", "Editar letra"], ["timeline", "Timeline"], ["notes", "Observaciones"]] as const).map(([key, label]) =>
            <button key={key} type="button" aria-pressed={mode === key} onClick={() => { playback?.pauseMonitor(); setMode(key); }}>{label}</button>)}
        </div>
        {mode === "lyrics" && transcription && <button className="takenote-confidence" type="button"
          aria-pressed={showConfidence} aria-label="Mostrar palabras dudosas" title="Mostrar palabras dudosas"
          onClick={() => setShowConfidence(value => !value)}>
          <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.5" />
          </svg>
        </button>}
        <button className="quiet" disabled={!values.lyrics.trim() && !values.lrc.trim()} onClick={async () => {
          try {
            await navigator.clipboard.writeText(Object.entries(transcriptionLabels).filter(([key]) => values[key]?.trim())
              .map(([key, label]) => label + "\n" + values[key]).join("\n\n"));
            setCopyState("Copiado");
          } catch { setCopyState("Abre Editar letra para copiar manualmente."); }
        }}>Copiar todo</button>
        <span role="status" className="copy-feedback">{copyState || draftStatus}</span>
      </header>
      <div className={mode === "edit" ? "lyric-body with-editor" : "lyric-body"}>
      {mode === "timeline" && <TakenoteTimeline cues={exportProject.lines} tracks={channels} fullMix={inputMode === "full-mix"} duration={duration} time={time} lrc={values.lrc}
        highlight={(track, start, text) => {
          const band = wordConfidence(track, start, text);
          return band && confidenceFilters.includes(band) ? band : undefined;
        }} loop={loop} setLoop={setLoop} disabled={job.busy} onEdit={(lrc, moved) => editValues({ ...values, lrc,
          wordEnds: JSON.stringify({ ...wordEnds, ...Object.fromEntries(moved.map(item =>
            [wordEndKey(item.line, item.word, item.start, item.text), item.end])) }),
        }, false)}
        onWordEnd={(line, word, start, text, end) => editValues({
          ...values, wordEnds: JSON.stringify({ ...wordEnds, [wordEndKey(line, word, start, text)]: end }),
        }, false)} seek={seconds => {
          playback?.pauseMonitor();
          if (player.current) player.current.currentTime = Math.min(duration, seconds);
          setTime(seconds);
        }} />}
      {(mode === "lyrics" || mode === "edit") && <div className="lyric-stage" ref={stage}>
        {lines.length ? lines.map((line, index) => {
          const current = activeByTrack.get(exportProject.lines[index].track) === index;
          const lineTrack = exportProject.lines[index]?.track;
          if (mode === "edit" && visibleTrack !== "all" && lineTrack !== visibleTrack) return null;
          if (mode === "edit") return <div className="takenote-editor-line" key={index}>
            <div className="takenote-editor-line-meta">
              <time>{line.time === null ? "" : formatMark(line.time)}</time>
              {editorTracks.length > 1 && lineTrack && <small>{trackLabels[lineTrack]}</small>}
            </div>
            <div>{line.words.map((word, position) => {
              if (!word.text.trim()) return null;
              const band = word.time === null ? undefined : wordConfidence(exportProject.lines[index]?.track, word.time, word.text);
              return <button key={position} type="button" disabled={job.busy}
                aria-label={`Editar ${word.text.trim()}`} title="Editar texto"
                aria-pressed={wordEdit?.line === index && wordEdit.word === position}
                data-confidence={band && confidenceFilters.includes(band) ? band : undefined}
                onClick={() => { setWordEditError(""); setWordEdit({ line: index, word: position, original: word.text, text: word.text.trim() }); }}>
                {word.text.trim()}
              </button>;
            })}</div>
          </div>;
          return <button key={index} ref={index === scrollTarget ? activeRef : undefined}
            className={"lyric-line" + (exportProject.lines[index]?.track.startsWith("adlib") ? " takenote-adlib" : "") + (current ? " current" : "") + (line.time === null ? " untimed" : "")}
            aria-current={current ? "true" : undefined}
            onClick={() => { if (player.current && line.time !== null) { playback?.pauseMonitor(); player.current.currentTime = line.time; setTime(line.time); } }}>
            {line.words.map((word, position) => {
              if (word.time === null) return <span key={position}>{word.text}</span>;
              const start = word.time;
              const cue = exportProject.lines[index]?.words?.find(item => item.start === start && item.text === word.text.trim());
              const end = cue?.end ?? start;
              const amount = current && time >= start ? (end > start ? Math.min(1, (time - start) / (end - start)) : 1) : 0;
              const confidence = wordConfidence(exportProject.lines[index]?.track, start, word.text);
              const highlight = showConfidence && (confidence === "low" || confidence === "very-low");
              return <span key={position} className="takenote-live-word" data-confidence={highlight ? confidence : undefined}
                style={{ "--word-progress": (amount * 100) + "%" } as CSSProperties}
                onClick={event => {
                  if (!player.current) return;
                  event.stopPropagation();
                  playback?.pauseMonitor();
                  player.current.currentTime = start;
                  setTime(start);
                }}>{word.text}</span>;
            })}
          </button>;
        }) : <div className="lyric-empty">
          <h2>Letra sincronizada</h2>
          <p>Carga un audio o pega la letra para empezar.</p>
          <button onClick={() => { playback?.pauseMonitor(); setMode("edit"); setSourceEditorOpen(true); }}>Pegar letra</button>
        </div>}
      </div>}
      {mode === "edit" && <div className="lyric-editor">
        <div className="actions" aria-label="Historial de la letra">
          <button disabled={job.busy || !history.past.length} onClick={() => { dispatch({ type: "undo" }); setMatches(undefined); setReview(""); }}>Deshacer</button>
          <button disabled={job.busy || !history.future.length} onClick={() => { dispatch({ type: "redo" }); setMatches(undefined); setReview(""); }}>Rehacer</button>
          <button disabled={job.busy || !Object.values(values).some(value => value.trim())}
            onClick={() => dispatch({ type: "save" })}>Guardar versión</button>
          {versions.length > 0 && <select aria-label="Restaurar versión" disabled={job.busy} value=""
            onChange={event => {
              dispatch({ type: "restore", index: Number(event.target.value) });
              setMatches(undefined);
              setReview("");
            }}>
            <option value="" disabled>Restaurar versión</option>
            {versions.map((version, index) => <option key={index} value={index}>{version.label}</option>)}
          </select>}
        </div>
        {wordEdit && <form className="actions takenote-word-edit" onSubmit={event => { event.preventDefault(); saveWord(); }}>
          <label>Texto seleccionado
            <input autoFocus value={wordEdit.text} onChange={event => setWordEdit({ ...wordEdit, text: event.target.value })}
              onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); setWordEdit(undefined); } }} />
          </label>
          <button type="submit" disabled={job.busy || !wordEdit.text.trim() || /[<>]/.test(wordEdit.text)}>Aplicar texto</button>
          <button type="button" disabled={job.busy || !wordEdit.text.trim() || /[<>]/.test(wordEdit.text) || wordEdit.text.trim() === wordEdit.original.trim()}
            onClick={() => saveWord("insert")}>Insertar después</button>
          <button type="button" disabled={job.busy} onClick={() => saveWord("remove")}>Eliminar selección</button>
          <button type="button" onClick={() => setWordEdit(undefined)}>Cancelar edición</button>
          {wordEditError && <p role="alert">{wordEditError}</p>}
        </form>}
        <details className="takenote-source-editor" open={sourceEditorOpen}
          onToggle={event => setSourceEditorOpen(event.currentTarget.open)}>
          <summary>Letra y marcas LRC</summary>
          <CodeFields labels={{ lyrics: "Letra", lrc: "Tiempos y palabras" }} values={values} update={editValues} readOnly={job.busy} />
          <div className="actions"><button disabled={job.busy} onClick={() => editValues({
            ...values, lrc: values.lrc + (values.lrc ? "\n" : "") + "[" + formatMark(time) + "]",
          })}>Añadir marca a {formatMark(time)}</button></div>
          <p>Usa [mm:ss.xx] para una línea y &lt;mm:ss.xx&gt; delante de una palabra. Puedes abrir el reproductor para revisar los cambios.</p>
        </details>
      </div>}
      {mode === "notes" && <div className="lyric-editor">
        <CodeFields labels={{ language: "Idioma detectado", notes: "Observaciones" }} values={values} update={editValues} readOnly={job.busy} />
        {matches && <section aria-label="Comparación con la referencia">
          <h3>Comparación con la referencia</h3>
          <p>{matches.length} de {lines.length} líneas con coincidencia. La letra conserva tu edición.</p>
          {matches.filter(match => match.differences.length > 0).map(match => <details key={match.line}>
            <summary>Línea {match.line + 1} · {match.differences.length} diferencias</summary>
            <p>{match.reference}</p>
            <ul>{match.differences.map((item, index) => <li key={index}>
              {item.heard ?? "Sin palabra en la letra"} → {item.reference ?? "Sin palabra en la referencia"}
            </li>)}</ul>
          </details>)}
          {matches.some(match => match.differences.length > 0) && <button disabled={job.busy} onClick={() =>
            job.run("Consultando Gemini…", async () => {
              const cases = matches.filter(match => match.differences.length > 0).map(match => ({
                line: match.line + 1, reference: match.reference, differences: match.differences,
              }));
              const text = JSON.stringify(cases);
              if (text.length > 12000) throw new Error("La comparación es demasiado extensa. Prueba con una sección de la letra.");
              const result: { review: string } = await (await request("ai", { action: "lyricReview", text })).json();
              setReview(result.review);
              return "Revisión textual lista.";
            })}>Enviar discrepancias de texto a Gemini</button>}
          {review && <><h4>Observaciones de Gemini</h4><p style={{ whiteSpace: "pre-wrap" }}>{review}</p></>}
        </section>}
        {transcription && <p>{transcription.lines.reduce((total, line) => total + line.words.length, 0)} palabras detectadas. Las marcas iniciales se pueden corregir en el editor.</p>}
      </div>}
      </div>
      <footer className="lyric-footer">
        {exportFormats.map(format => <button key={format} disabled={!lines.length || job.busy}
          onClick={() => downloadLyrics(format)}>
          {format === "enhanced" ? "LRC por palabra" : format.toUpperCase()} ↓
        </button>)}
        <details>
          <summary>Descargar ZIP</summary>
          <fieldset disabled={job.busy}>
            <legend>Formatos del ZIP</legend>
            {exportProject.lines.some(line => line.track !== "lead-1") && <label>Capas
              <select value={exportLayers} onChange={event => setExportLayers(event.target.value as typeof exportLayers)}>
                <option value="all">Voces principales y ad-libs</option>
                <option value="leads">Solo voces principales</option>
                <option value="separate">Capas por separado</option>
              </select>
            </label>}
            {exportFormats.map(format => <label key={format} className="check">
              <input type="checkbox" checked={zipFormats.includes(format)} onChange={event => {
                const checked = event.target.checked;
                setZipFormats(previous => checked ? [...previous, format] : previous.filter(item => item !== format));
              }} />{format === "enhanced" ? "LRC por palabra" : format.toUpperCase()}
            </label>)}
            <button disabled={!lines.length || !zipFormats.length} onClick={() => job.run("Preparando ZIP…", () => {
              const zip = exportLyricsZip(exportProject, zipFormats, exportLayers);
              download(new Blob([new Uint8Array(zip)], { type: "application/zip" }),
                exportFilename(name, "txt").replace(/\.txt$/, ".zip"));
            })}>Descargar selección ↓</button>
          </fieldset>
        </details>
        <small>La lectura de Enhanced LRC depende del reproductor. TTML estándar, con perfil Apple Music por validar.</small>
      </footer>
    </section>
  </div>;
}
