"use client";

import { useEffect, useRef, useState } from "react";
import { basename, download, media } from "../lib/client-media";
import { emptyFields, metadataLabels, type Fields } from "../lib/fields";
import type { defaults } from "../lib/limits";
import { CodeFields, Field, FilePicker, Panel, Status, useBlobUrl, useJob } from "./common";

type Limits = typeof defaults;
const { references: _references, ...stampLabels } = metadataLabels;

export function Stamp({ limits, imported, coverFromSleeve }: { limits: Limits; imported: Fields; coverFromSleeve?: File }) {
  const [audio, setAudio] = useState<File>();
  const [cover, setCover] = useState<File>();
  const [values, setValues] = useState(() => emptyFields(stampLabels));
  const job = useJob();
  const wav = audio && /\.wav$/i.test(audio.name);
  const coverUrl = useBlobUrl(cover);
  return <div className="columns">
    <Panel title="Archivo y portada">
      <FilePicker label="Seleccionar audio" kind="audio" limit={limits.audio} durationLimit={limits.duration} file={audio} disabled={job.busy} onFile={setAudio} />
      {coverUrl && <div className="cover-preview video-frame" data-loaded={Boolean(coverUrl)}><img src={coverUrl} alt="Portada para las etiquetas" /></div>}
      <details className="disclosure"><summary>Añadir portada y ver formatos</summary>
      <FilePicker label="Seleccionar portada" kind="image" limit={limits.image} file={cover} disabled={job.busy} onFile={setCover} />
      <button disabled={!coverFromSleeve || job.busy} onClick={() => setCover(coverFromSleeve)}>Usar portada de SLEEVE</button>
      <p>{wav ? "WAV PCM: título, productor y género. BPM, tonalidad y referencia de portada se guardan en JSON." :
        "MP3: título, productor, género, BPM, tonalidad y portada mediante ID3v2.3."}</p>
      <p>La copia usa el sufijo «-stamp». Los datos adjuntos se guardan como archivos aparte.</p>
      </details>
      <Status {...job} />
    </Panel>
    <Panel title="Ficha de etiquetas">
      <header className="track-facts"><div><small>{wav ? "WAV PCM" : "ID3 · MP3"}</small><h3>{values.title || audio?.name || "Tu siguiente beat"}</h3></div>
        {values.genre && <span>{values.genre}</span>}</header>
      <button disabled={!imported.title} onClick={() => setValues({ ...values, ...imported })}>Importar de DROPKIT</button>
      <details className="disclosure"><summary>Editar etiquetas</summary>
        <CodeFields labels={stampLabels} values={values} update={setValues} />
      </details>
      <div className="actions">
        <button className="primary" disabled={job.busy} onClick={() => job.run("Escribiendo etiquetas…", async () => {
          if (!audio) throw new Error("Selecciona un WAV o MP3.");
          const extension = wav ? ".wav" : ".mp3";
          if (Object.values(values).some(value => value.length > 1000)) throw new Error("Cada etiqueta admite hasta 1000 caracteres.");
          const blob = await (await media("stamp", audio, { fields: JSON.stringify(values), ...(cover ? { cover } : {}) })).blob();
          download(blob, basename(audio.name) + "-stamp" + extension);
        }, "Copia preparada para descargar.")}>Crear copia etiquetada</button>
        <button onClick={() => download(new Blob([JSON.stringify({ ...values, portada: cover?.name ?? "" }, null, 2)], {
          type: "application/json",
        }), (audio ? basename(audio.name) : "etiquetas") + "-stamp.json")}>Descargar JSON lateral</button>
        {wav && cover && <button onClick={() => download(cover, basename(audio!.name) + "-portada." + cover.name.split(".").at(-1))}>Descargar copia de portada</button>}
      </div>
    </Panel>
  </div>;
}

type Metrics = { series?: [number, number | null][]; integrated: number; short: number | null; sample: number; truePeak: number; range: number | null; fullScale: boolean };
const measurements = [
  ["Integrado", "integrated", "LUFS"], ["Últimos 3 segundos", "short", "LUFS"],
  ["Pico de muestra", "sample", "dBFS"], ["Pico verdadero", "truePeak", "dBTP"], ["Rango", "range", "LU"],
] as const;

function LoudnessChart({ series }: { series?: [number, number | null][] }) {
  const width = 520, height = 140, xStart = 42, yStart = 14;
  const end = series?.at(-1)?.[0] || 1;
  const chartX = (seconds: number) => xStart + (width - xStart - 10) * seconds / end;
  const chartY = (value: number) => yStart + (height - yStart - 27) * Math.max(0, Math.min(1, -value / 60));
  let breaks = true;
  const path = series?.map(([time, value]) => {
    if (value === null) { breaks = true; return ""; }
    const command = breaks ? "M" : "L";
    breaks = false;
    return command + chartX(time).toFixed(1) + " " + chartY(value).toFixed(1);
  }).join("");
  return <div className="chart">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Sonoridad de corto plazo en LUFS a lo largo de la canción">
      {[0, -15, -30, -45, -60].map(value => <g key={value}>
        <text x="5" y={chartY(value) + 4} fill="var(--muted)" fontSize="10">{value}</text>
        <line x1={xStart} x2={width - 10} y1={chartY(value)} y2={chartY(value)} stroke="var(--line)" />
      </g>)}
      <text x={xStart} y={height - 3} fill="var(--muted)" fontSize="10">0 s</text>
      {series && <text x={width - 45} y={height - 3} fill="var(--muted)" fontSize="10">{Math.round(end)} s</text>}
      {path && <path d={path} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
    </svg>
    <small>{path ? "Sonoridad en ventanas de 3 s · LUFS" : "Analiza un WAV para ver su curva de sonoridad."}</small>
  </div>;
}

function Comparison({ original, copy, gain }: { original: string; copy: string; gain: number }) {
  const main = useRef<HTMLAudioElement>(null);
  const processed = useRef<HTMLAudioElement>(null);
  const [equalize, setEqualize] = useState(true);
  useEffect(() => {
    if (main.current) main.current.volume = equalize ? Math.min(1, 10 ** (gain / 20)) : 1;
    if (processed.current) processed.current.volume = equalize ? Math.min(1, 10 ** (-gain / 20)) : 1;
  }, [equalize, gain]);
  return <>
    <label className="check"><input type="checkbox" checked={equalize} onChange={event => setEqualize(event.target.checked)} /> Igualar ganancia de escucha</label>
    <div className="field"><span>Original</span><audio aria-label="Original" controls src={original} ref={main} onPlay={() => processed.current?.pause()} /></div>
    <div className="field"><span>Copia</span><audio aria-label="Copia" controls src={copy} ref={processed} onPlay={() => main.current?.pause()} /></div>
  </>;
}

export function Level({ limits }: { limits: Limits }) {
  const [audio, setAudio] = useState<File>();
  const [metrics, setMetrics] = useState<Metrics>();
  const [render, setRender] = useState<{ blob: Blob; metrics: Metrics; gain: number }>();
  const [target, setTarget] = useState("-14");
  const [ceiling, setCeiling] = useState("-1");
  const [profile, setProfile] = useState("base");
  const job = useJob();
  const original = useBlobUrl(audio);
  const output = useBlobUrl(render?.blob);
  return <div className="columns">
    <Panel title="Medir volumen y picos">
      <FilePicker label="Seleccionar WAV" kind="wav" limit={limits.audio} durationLimit={limits.duration} file={audio} disabled={job.busy} onFile={file => {
        setAudio(file); setMetrics(undefined); setRender(undefined);
      }} />
      <button className="primary" disabled={job.busy || !audio} onClick={() => job.run("Midiendo WAV…", async () => {
        if (!audio) throw new Error("Selecciona un WAV PCM mono o estéreo.");
        setMetrics(await (await media("measure", audio)).json());
      })}>Analizar WAV</button>
      {metrics && <><LoudnessChart series={metrics.series} />
      <dl className="meters">{measurements.map(([label, key, unit]) => <div key={key}>
        <dt>{label}</dt><dd>{metrics?.[key] == null ? "—" : metrics[key].toFixed(1) + " " + unit}</dd>
      </div>)}</dl></>}
      {metrics && metrics.short === null && <p>La ventana final es silenciosa o el WAV dura menos de 3 segundos.</p>}
      {metrics?.fullScale && <p className="error">El pico de muestra alcanza escala completa. Revisa posible clipping.</p>}
      <Status {...job} />
    </Panel>
    <Panel title="Versión ajustada">
      <Field label="Perfil"><select value={profile} onChange={event => {
        const next = event.target.value;
        setProfile(next);
        if (next !== "custom") { setTarget("-14"); setCeiling(next === "antian" ? "-2" : "-1"); }
      }}><option value="base">Base · −14 LUFS / −1 dBTP</option><option value="antian">Antian experimental · techo −2 dBTP</option>
        <option value="custom">Personalizado</option></select></Field>
      {profile === "custom" && <div className="row">
        <Field label="Objetivo LUFS"><input type="number" min="-36" max="-2" step="0.1" value={target} onChange={event => { setTarget(event.target.value); setProfile("custom"); }} /></Field>
        <Field label="Techo dBTP"><input type="number" min="-12" max="0" step="0.1" value={ceiling} onChange={event => { setCeiling(event.target.value); setProfile("custom"); }} /></Field>
      </div>}
      <details className="disclosure"><summary>Qué mide LEVEL</summary>
      <p>LUFS indica qué tan fuerte se percibe el tema. El techo dBTP limita el pico al exportar.</p>
      <p>Ganancia fija, limitada por el techo de pico verdadero. La sonoridad final puede quedar por debajo del objetivo. La reproducción depende de la plataforma y del contexto.</p>
      </details>
      <div className="actions">
        <button className="primary" disabled={job.busy} onClick={() => job.run("Generando WAV de 24 bits…", async () => {
          if (!audio) throw new Error("Selecciona un WAV PCM.");
          if (!target.trim() || !ceiling.trim()) throw new Error("Completa el objetivo y el techo.");
          const response = await media("level", audio, { target, ceiling });
          setRender({
            metrics: JSON.parse(response.headers.get("X-Signature-Level") ?? "{}"),
            gain: Number(response.headers.get("X-Signature-Gain")), blob: await response.blob(),
          });
        })}>Crear WAV ajustado</button>
        {render && audio && <button onClick={() => download(render.blob, basename(audio.name) + "-level.wav")}>Descargar WAV</button>}
      </div>
      {render && <p>{render.metrics.integrated.toFixed(1)} LUFS · {render.metrics.truePeak.toFixed(1)} dBTP · ganancia {render.gain.toFixed(2)} dB</p>}
      {original && output && render && <Comparison original={original} copy={output} gain={render.gain} />}
    </Panel>
  </div>;
}
