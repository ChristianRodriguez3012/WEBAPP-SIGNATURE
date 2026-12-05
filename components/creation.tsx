"use client";

import { useState } from "react";
import { basename, download, media, request, textFile } from "../lib/client-media";
import { emptyFields, extractName, metadataLabels, sleeveLabels, youtubeDraft, youtubeLabels } from "../lib/fields";
import type { Fields } from "../lib/fields";
import { MiB, type defaults } from "../lib/limits";
import { CodeFields, Field, FilePicker, Panel, Status, useBlobUrl, useJob } from "./common";

type Limits = typeof defaults;
const lyricLabels = { lyrics: "Letra", lrc: "Marcas LRC", language: "Idioma", notes: "Observaciones" };

export function Takenote({ limits }: { limits: Limits }) {
  const [audio, setAudio] = useState<File>();
  const [values, setValues] = useState(() => emptyFields(lyricLabels));
  const [consent, setConsent] = useState(false);
  const job = useJob();
  const audioUrl = useBlobUrl(audio);
  const name = audio ? basename(audio.name) : "letra";
  return <div className="columns">
    <Panel title="Audio de origen">
      <FilePicker label="Seleccionar audio" kind="audio" limit={limits.audio} durationLimit={limits.duration} file={audio} onFile={file => { setAudio(file); setConsent(false); }} />
      {audioUrl && <audio src={audioUrl} controls />}
      <label className="check"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
        Autorizo enviar este audio a Gemini para transcribirlo.</label>
      <p>La transcripción admite hasta {limits.transcription} MiB. Requiere Gemini. El modo manual mantiene el audio en tu equipo.</p>
      <button className="primary" disabled={job.busy} onClick={() => job.run("Transcribiendo…", async () => {
        if (!audio || audio.size > limits.transcription * MiB || !consent) throw new Error("Selecciona un audio dentro del límite y autoriza el envío.");
        const form = new FormData();
        form.set("audio", audio);
        form.set("consent", "yes");
        setValues(await (await request("ai", form)).json());
      })}>Transcribir con IA</button>
      <Status {...job} />
    </Panel>
    <Panel title="Letra y sincronización">
      <CodeFields labels={lyricLabels} values={values} update={setValues} />
      <p>Ajusta las marcas como [00:12.34] al inicio de cada línea.</p>
      <div className="actions">
        <button disabled={!values.lyrics.trim()} onClick={() => download(textFile(values.lyrics), name + ".txt")}>Descargar TXT</button>
        <button disabled={!values.lrc.trim() || job.busy} onClick={() => job.run("Validando marcas…", () => {
          const lines = values.lrc.split("\n").filter(line => line.trim());
          if (lines.some(line => !/^\[\d{2,}:[0-5]\d\.\d{2}\]/.test(line.trim()))) throw new Error("Añade una marca [mm:ss.xx] válida a cada línea del LRC.");
          download(textFile(values.lrc), name + ".lrc");
        })}>Descargar LRC</button>
      </div>
    </Panel>
  </div>;
}

export function Dropkit({ limits, share }: { limits: Limits; share: (fields: Fields) => void }) {
  const [audio, setAudio] = useState<File>();
  const [cover, setCover] = useState<File>();
  const [data, setData] = useState(() => emptyFields(metadataLabels));
  const [outputs, setOutputs] = useState(() => emptyFields(youtubeLabels));
  const [source, setSource] = useState("");
  const [video, setVideo] = useState<{ blob: Blob; name: string }>();
  const videoUrl = useBlobUrl(video?.blob);
  const job = useJob();
  return <div className="columns">
    <div className="stack">
      <Panel title="Audio y portada">
        <FilePicker label="Seleccionar audio" kind="audio" limit={limits.audio} durationLimit={limits.duration} file={audio} onFile={file => {
          setAudio(file);
          setData(extractName(file.name));
          setSource("Extraído del nombre. Revisa los campos vacíos o ambiguos.");
        }} />
        <FilePicker label="Seleccionar portada" kind="image" limit={limits.image} file={cover} onFile={setCover} />
        <div className="actions">
          <button className="primary" disabled={job.busy} onClick={() => job.run("Renderizando MP4…", async () => {
            if (!audio || !cover) throw new Error("Selecciona audio y portada.");
            const blob = await (await media("video", audio, { cover })).blob();
            setVideo({ blob, name: basename(audio.name) + "-youtube.mp4" });
          })}>Renderizar MP4</button>
          {video && <button onClick={() => download(video.blob, video.name)}>Descargar MP4</button>}
        </div>
        <p>1280 × 720 · H.264 y AAC. Render en tu servidor local mediante FFmpeg.</p>
        {videoUrl && <video src={videoUrl} controls />}
        <Status {...job} />
      </Panel>
      <Panel title="Datos del beat">
        {source && <p>{source}</p>}
        <CodeFields labels={metadataLabels} values={data} update={setData} />
        <div className="actions">
          <button disabled={!audio || job.busy} onClick={() => job.run("Interpretando nombre…", async () => {
            setData(await (await request("ai", { action: "filename", text: audio?.name })).json());
            setSource("Interpretación del nombre por Gemini. Confirma los datos antes de usarlos.");
          })}>Interpretar con Gemini</button>
          <button onClick={() => { share(data); }}>Usar datos en otros módulos</button>
        </div>
      </Panel>
    </div>
    <Panel title="Metadatos de YouTube">
      <div className="actions">
        <button onClick={() => setOutputs(youtubeDraft(data))}>Crear borrador local</button>
        <button disabled={job.busy} onClick={() => job.run("Generando metadatos…", async () => {
          if (!data.title.trim()) throw new Error("Escribe un título.");
          setOutputs(await (await request("ai", { action: "youtube", text: JSON.stringify(data) })).json());
        })}>Generar con Gemini</button>
      </div>
      <CodeFields labels={youtubeLabels} values={outputs} update={setOutputs} />
      <p>Descarga el MP4 y pega los metadatos en YouTube Studio.</p>
    </Panel>
  </div>;
}

export function Sleeve({ imported }: { imported: Fields }) {
  const [name, setName] = useState("");
  const [values, setValues] = useState(() => emptyFields(sleeveLabels));
  const [aspect, setAspect] = useState("1:1");
  const [image, setImage] = useState<Blob>();
  const url = useBlobUrl(image);
  const job = useJob();
  return <div className="columns">
    <Panel title="Dirección de arte">
      <Field label="Nombre del beat"><input value={name} onChange={event => setName(event.target.value)} /></Field>
      <div className="actions">
        <button disabled={!imported.title} onClick={() => setName(imported.title)}>Usar título de DROPKIT</button>
        <button onClick={() => name.trim() && setValues(previous => ({ ...previous,
          prompt: "Portada musical original para «" + name.trim() + "». Define atmósfera, composición, iluminación y paleta. Sin logotipos ni copias de portadas.",
        }))}>Crear prompt manual</button>
        <button disabled={job.busy} onClick={() => job.run("Preparando dirección…", async () => {
          if (!name.trim()) throw new Error("Introduce el nombre del beat.");
          setValues(await (await request("ai", { action: "sleeve", text: name })).json());
        })}>Proponer con Gemini</button>
      </div>
      <CodeFields labels={sleeveLabels} values={values} update={setValues} />
    </Panel>
    <Panel title="Portada">
      <Field label="Formato"><select value={aspect} onChange={event => setAspect(event.target.value)}>
        <option value="1:1">Cuadrado 1:1</option><option value="16:9">Horizontal 16:9</option>
      </select></Field>
      <div className="actions">
        <button className="primary" disabled={job.busy} onClick={() => job.run("Generando portada…", async () => {
          if (!values.prompt.trim()) throw new Error("Escribe o genera un prompt.");
          setImage(await (await request("ai", { action: "image", text: values.prompt, aspect })).blob());
        })}>Generar imagen</button>
        {image && <button onClick={() => download(image, "sleeve." + (image.type === "image/jpeg" ? "jpg" : "png"))}>Descargar portada</button>}
      </div>
      {url ? <img className="art" src={url} alt="Portada musical generada" /> : <p>La generación de imagen requiere GEMINI_API_KEY. Puedes editar y copiar el prompt sin clave.</p>}
      <Status {...job} />
    </Panel>
  </div>;
}
