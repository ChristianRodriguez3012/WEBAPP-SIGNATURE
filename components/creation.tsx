"use client";

import { useCallback, useEffect, useState } from "react";
import { basename, download, media, request } from "../lib/client-media";
import { emptyFields, extractName, metadataLabels, sleeveLabels, youtubeDraft, youtubeLabels, type Fields } from "../lib/fields";
import type { defaults } from "../lib/limits";
import { CodeFields, Field, FilePicker, Panel, Status, useBlobUrl, useJob } from "./common";
import type { MusicTransfer } from "./keyscan";
import { Chips, CoverPlaceholder, GeminiSetup, Review } from "./studio-ui";

type Limits = typeof defaults;
type SharedProps = { coverFromSleeve?: File; geminiReady: boolean };
const genres = ["Trap", "Hip-hop", "R&B", "Drill", "Reggaetón", "Afrobeat"];
const moods = ["Nocturna", "Melancólica", "Energética", "Cinematográfica", "Etérea"];

export function Dropkit({ limits, share, coverFromSleeve, geminiReady, openSleeve, incomingMusic, clearMusic }: SharedProps & {
  limits: Limits; share: (fields: Fields) => void; openSleeve: (fields: Fields) => void;
  incomingMusic?: MusicTransfer; clearMusic: () => void;
}) {
  const [audio, setAudio] = useState<File>();
  const [cover, setCover] = useState<File>();
  const [data, setData] = useState(() => emptyFields(metadataLabels));
  const [outputs, setOutputs] = useState(() => emptyFields(youtubeLabels));
  const [source, setSource] = useState("");
  const [suggested, setSuggested] = useState<Fields>();
  const [quality, setQuality] = useState("1080");
  const [video, setVideo] = useState<{ blob: Blob; name: string; audio: File; cover: File; quality: string }>();
  const coverUrl = useBlobUrl(cover);
  const videoUrl = useBlobUrl(video?.blob);
  const currentVideo = video?.audio === audio && video?.cover === cover && video?.quality === quality;
  const renderJob = useJob();
  const nameJob = useJob();
  const youtubeJob = useJob();

  function selectAudio(file: File) {
    const draft = extractName(file.name);
    setAudio(file);
    setData(draft);
    setSuggested(undefined);
    setSource("Datos reconocidos en el nombre del archivo");
  }
  return <div className="release-layout">
    <div className="stack">
      {incomingMusic && <Panel title="Análisis de KEYSCAN">
        <p>{incomingMusic.file.name} · {[incomingMusic.bpm && incomingMusic.bpm + " BPM", incomingMusic.key].filter(Boolean).join(" · ")}</p>
        <div className="actions">
          <button type="button" className="primary" disabled={renderJob.busy || nameJob.busy} onClick={() => {
            const file = incomingMusic.file;
            const sameAudio = audio?.name === file.name && audio.size === file.size && audio.lastModified === file.lastModified;
            const draft = sameAudio ? data : extractName(file.name);
            if (!sameAudio) {
              setAudio(file);
              setOutputs(emptyFields(youtubeLabels));
            }
            setSuggested(undefined);
            setData({ ...draft, bpm: incomingMusic.bpm || draft.bpm, key: incomingMusic.key || draft.key });
            setSource(incomingMusic.source ? incomingMusic.source + " · KEYSCAN" : "Estimación de KEYSCAN aplicada a la ficha");
            clearMusic();
          }}>Cargar audio y aplicar análisis</button>
          <button type="button" onClick={clearMusic}>Descartar</button>
        </div>
      </Panel>}
      <Panel title="Composición del video">
        <div className="row">
          <FilePicker label="Seleccionar audio" kind="audio" limit={limits.audio} durationLimit={limits.duration} file={audio}
            disabled={renderJob.busy || nameJob.busy} onFile={selectAudio} />
          <FilePicker label="Seleccionar portada" kind="image" limit={limits.image} file={cover} disabled={renderJob.busy} onFile={setCover} />
        </div>
        <div className="actions">
          <button disabled={renderJob.busy || !coverFromSleeve} onClick={() => setCover(coverFromSleeve)}>Usar portada de SLEEVE</button>
          <button onClick={() => openSleeve(data)}>Crear en SLEEVE ↗</button>
        </div>
        {(coverUrl || currentVideo) && <div className="cover-preview video-frame" data-loaded={Boolean(coverUrl)}>
          {currentVideo && videoUrl ? <video src={videoUrl} poster={coverUrl || undefined} controls preload="metadata" aria-label="Vista previa del MP4" /> :
            coverUrl ? <img src={coverUrl} alt="Portada del video" /> : <CoverPlaceholder label="Sin portada" />}
        </div>}
        <div className="actions">
          <button className="primary" disabled={renderJob.busy || !audio || !cover} onClick={() => renderJob.run("Renderizando video y codificando audio…", async () => {
            if (!audio || !cover) throw new Error("Selecciona audio y portada.");
            const blob = await (await media("video", audio, { cover, resolution: quality })).blob();
            setVideo({ blob, name: basename(audio.name) + "-" + quality + "p.mp4", audio, cover, quality });
          })}>Renderizar MP4</button>
          {video && <button onClick={() => download(video.blob, video.name)}>{currentVideo ? "Descargar MP4" : "Descargar el MP4 anterior"}</button>}
        </div>
        <details className="disclosure">
          <summary>Calidad de video · {quality}p</summary>
          <Chips options={["1080p", "720p"]} value={quality + "p"} onSelect={value => setQuality(value.slice(0, -1))} />
          <small>H.264 · AAC-LC · 48 kHz · 384 kb/s estéreo</small>
        </details>
        <Status {...renderJob} />
      </Panel>
      <Panel title="Ficha del beat">
        <header className="track-facts"><div><small>{source || "Beat"}</small><h3>{data.title || "Selecciona un archivo"}</h3></div>
          {data.bpm && <span><b>{data.bpm}</b> BPM</span>}{data.key && <span>{data.key}</span>}</header>
        <div className="actions">
          <button disabled={!audio || !geminiReady || nameJob.busy} onClick={() => nameJob.run("Interpretando el nombre…", async () => {
            const proposal: Fields = await (await request("ai", { action: "filename", text: audio?.name })).json();
            setSuggested(proposal);
          })}>Sugerir datos</button>
          <button disabled={!geminiReady || !data.title.trim() || nameJob.busy} onClick={() => nameJob.run("Revisando escritura…", async () => {
            setSuggested(await (await request("ai", { action: "reviewBeat", text: JSON.stringify(data) })).json());
          })}>Revisar escritura</button>
          <button disabled={!data.title.trim()} onClick={() => share(data)}>Compartir con otros módulos</button>
        </div>
        {suggested && <Review key={JSON.stringify(suggested)} proposed={suggested} current={data} labels={metadataLabels}
          apply={changes => { setData({ ...data, ...changes }); setSuggested(undefined); setSource("Ficha revisada por ti"); }} />}
        <details className="disclosure"><summary>Editar y copiar datos</summary>
          <CodeFields labels={metadataLabels} values={data} update={setData} readOnly={nameJob.busy} />
        </details>
        <Status {...nameJob} />
      </Panel>
    </div>
    <Panel title="Texto para YouTube">
      {data.title || outputs.title ? <div className="launch-preview">
        <strong>{outputs.title || data.title}</strong>
        {outputs.description && <small>{outputs.description}</small>}
      </div> : <p>Selecciona un audio para preparar los metadatos de YouTube.</p>}
      <div className="actions">
        {geminiReady ? <button className="primary" disabled={youtubeJob.busy || !data.title.trim()} onClick={() => youtubeJob.run("Generando metadatos…", async () => {
          setOutputs(await (await request("ai", { action: "youtube", text: JSON.stringify(data) })).json());
        })}>Crear metadatos con Gemini</button> : <GeminiSetup />}
        <button disabled={youtubeJob.busy || !data.title.trim()} onClick={() => setOutputs(youtubeDraft(data))}>Completar con mis datos</button>
      </div>
      {data.title && <p>Usa la ficha del beat como base y edita el resultado antes de copiarlo a YouTube Studio.</p>}
      <details className="disclosure" open={Boolean(Object.values(outputs).some(value => value.trim()))}>
        <summary>Editar y copiar metadatos</summary>
        <CodeFields labels={youtubeLabels} values={outputs} update={setOutputs} readOnly={youtubeJob.busy} />
      </details>
      <Status {...youtubeJob} />
    </Panel>
  </div>;
}

export function Sleeve({ imported, incoming, geminiReady, shareCover }: { imported: Fields; incoming?: Fields; geminiReady: boolean; shareCover: (file: File) => void }) {
  const [beat, setBeat] = useState(() => emptyFields(metadataLabels));
  const [inputName, setInputName] = useState("");
  const [refs, setRefs] = useState(["", "", ""]);
  const [values, setValues] = useState(() => emptyFields(sleeveLabels));
  const [aspect, setAspect] = useState("1:1");
  const [direction, setDirection] = useState("Dirección artística");
  const [image, setImage] = useState<File>();
  const url = useBlobUrl(image);
  const job = useJob();

  const seed = useCallback((data: Fields) => {
    setBeat(data);
    setRefs([...data.references.split(",").map(reference => reference.trim()).slice(0, 3), "", "", ""].slice(0, 3));
    setValues(previous => ({ ...previous, genre: data.genre || previous.genre }));
  }, []);

  useEffect(() => { if (incoming) seed(incoming); }, [incoming, seed]);

  function brief() {
    return {
      title: beat.title.trim(), references: refs.map(ref => ref.trim()).filter(Boolean), genre: values.genre,
      mood: values.mood, bpm: beat.bpm, key: beat.key, format: aspect, direction,
    };
  }

  return <div className="release-layout sleeve-layout">
    <div className="stack">
      <Panel title="Idea para la portada">
        <Field label="Tomar el nombre de un WAV o MP3"><input type="file" accept=".wav,.mp3" disabled={job.busy} onChange={event => {
          const name = event.currentTarget.files?.[0]?.name;
          event.currentTarget.value = "";
          if (name) { setInputName(name); seed(extractName(name)); }
        }} /></Field>
        {inputName && <small>Nombre leído: {inputName}. El audio permanece en tu equipo.</small>}
        <div className="actions"><button disabled={!imported.title || job.busy} onClick={() => seed(imported)}>Importar ficha de DROPKIT</button></div>
        <Field label="Nombre del beat"><input value={beat.title} onChange={event => setBeat({ ...beat, title: event.target.value })} /></Field>
        <details className="disclosure"><summary>Referencias, género y detalles del beat</summary>
        <Chips options={["Dirección artística", "Retrato híbrido"]} value={direction} onSelect={setDirection} />
        <div className="row">{refs.map((reference, index) => <Field key={index} label={"Artista de referencia " + (index + 1)}>
          <input value={reference} onChange={event => setRefs(refs.map((item, position) => position === index ? event.target.value : item))}
            placeholder={index === 0 ? "Opcional" : "Añadir otro"} />
        </Field>)}</div>
        <div className="row">
          <Field label="BPM"><input inputMode="numeric" value={beat.bpm} onChange={event => setBeat({ ...beat, bpm: event.target.value })} /></Field>
          <Field label="Tonalidad"><input value={beat.key} onChange={event => setBeat({ ...beat, key: event.target.value })} /></Field>
        </div>
        <Field label="Género"><input value={values.genre} onChange={event => setValues({ ...values, genre: event.target.value })} /></Field>
        <Chips options={genres} value={values.genre} onSelect={genre => setValues({ ...values, genre })} />
        <Field label="Clima visual"><input placeholder="Ej. de madrugada, con luces frías" value={values.mood}
          onChange={event => setValues({ ...values, mood: event.target.value })} /></Field>
        <Chips options={moods} value={values.mood} onSelect={mood => setValues({ ...values, mood })} />
        </details>
      </Panel>
      <Panel title="Dirección visual">
        <div className="actions">
          <button className="primary" disabled={!geminiReady || job.busy || !beat.title.trim()} onClick={() => job.run("Diseñando el prompt…", async () => {
            setValues(await (await request("ai", { action: "sleeve", text: JSON.stringify(brief()) })).json());
          })}>Crear prompt con Gemini</button>
          <button disabled={job.busy || !beat.title.trim()} onClick={() => {
            const info = brief();
            setValues({ ...values, references: info.references.join(", "), prompt: [
              "Portada musical original para «" + info.title + "».", info.genre && "Género: " + info.genre + ".",
              info.mood && "Clima visual: " + info.mood + ".", info.references.length && "Referencias estéticas: " + info.references.join(", ") + ".",
              info.direction === "Retrato híbrido"
                ? "Crea un personaje de ficción combinando rasgos estilizados de las referencias; evita un retrato literal."
                : "Traduce las referencias en paleta, vestuario e iluminación para una composición original.",
              "Evita logotipos y copias de portadas oficiales.",
            ].filter(Boolean).join(" ") });
          }}>Preparar prompt con mis datos</button>
        </div>
        <details className="disclosure"><summary>{values.prompt.trim() ? "Revisar instrucciones de la portada" : "Escribir instrucciones para la portada"}</summary>
          <CodeFields labels={sleeveLabels} values={values} update={setValues} readOnly={job.busy} />
        </details>
      </Panel>
    </div>
    <Panel title="Lienzo de portada">
      <div className="actions"><Chips options={["1:1", "16:9"]} value={aspect} onSelect={setAspect} /><small>{aspect === "1:1" ? "Cuadrado" : "Horizontal"}</small></div>
      <div className="cover-preview" style={{ aspectRatio: aspect === "1:1" ? "1" : "16 / 9" }} data-loaded={Boolean(url)}>
        {url ? <img src={url} alt="Portada musical generada" /> : <CoverPlaceholder label={"Lienzo " + aspect} />}
      </div>
      {geminiReady ? <button className="primary" disabled={job.busy || !values.prompt.trim()}
        onClick={() => job.run("Generando la portada…", async () => {
          const blob = await (await request("ai", { action: "image", text: values.prompt, aspect })).blob();
          const next = new File([blob], "sleeve-" + aspect.replace(":", "x") + (blob.type === "image/jpeg" ? ".jpg" : ".png"), { type: blob.type });
          setImage(next);
          shareCover(next);
        })}>Generar portada</button> : <GeminiSetup />}
      {image && <div className="actions"><button onClick={() => download(image, image.name)}>Descargar portada</button><small>También disponible en DROPKIT y STAMP.</small></div>}
      <Status {...job} />
    </Panel>
  </div>;
}
