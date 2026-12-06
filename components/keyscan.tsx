"use client";

import { useState } from "react";
import { analyzeInBrowser } from "../lib/browser-music";
import { extractName } from "../lib/fields";
import { media } from "../lib/client-media";
import { MiB, type defaults } from "../lib/limits";
import {
  browserMusicLimits, camelotLabel, keyLabel, keyTag, minimumMusicSeconds, notes, parseKeyTag,
  type MusicAnalysis, type MusicalKey,
} from "../lib/music-analysis";
import { Field, FilePicker, Panel, Status, useJob } from "./common";

export type MusicTransfer = { file: File; bpm: string; key: string; source?: string };

export function Keyscan({ limits, localMedia, send }: {
  limits: typeof defaults; localMedia: boolean; send: (track: MusicTransfer) => void;
}) {
  const [track, setTrack] = useState<{ file: File; duration: number }>();
  const [result, setResult] = useState<MusicAnalysis>();
  const [selectedBpm, setSelectedBpm] = useState<number>();
  const [useAlternate, setUseAlternate] = useState(false);
  const [correction, setCorrection] = useState<{ bpm: number | null; key: MusicalKey | null; source: string }>();
  const [bpmInput, setBpmInput] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [copyFeedback, setCopyFeedback] = useState("");
  const job = useJob();
  const detectedTempo = result?.tempo;
  const estimatedBpm = selectedBpm ?? detectedTempo?.bpm ?? null;
  const estimatedKey = useAlternate ? result?.alternateKey : result?.key;
  const filename = track && extractName(track.file.name);
  const filenameBpm = filename?.bpm ? Number(filename.bpm) : null;
  const filenameKey = parseKeyTag(filename?.key ?? "");
  const filenameLabel = [filenameBpm && filenameBpm + " BPM", filenameKey && keyLabel(filenameKey)].filter(Boolean).join(" · ");
  const tempo = correction?.bpm ?? estimatedBpm ?? filenameBpm;
  const key = correction?.key ?? estimatedKey ?? filenameKey;
  const bpmSource = correction?.bpm != null ? correction.source : estimatedBpm === null && filenameBpm ? "Del nombre del archivo" : "";
  const keySource = correction?.key ? correction.source : !estimatedKey && filenameKey ? "Del nombre del archivo" : "";
  const hasDetails = Boolean(result || filenameLabel);
  const differsFromName = result && (
    (filenameBpm && detectedTempo && Math.abs(filenameBpm - detectedTempo.bpm) > 1) ||
    (filenameKey && result.key && keyTag(filenameKey) !== keyTag(result.key))
  );
  const bpm = Number(bpmInput.trim().replace(",", "."));
  const validBpm = Number.isFinite(bpm) && bpm >= 20 && bpm <= 400;
  const manualKey = parseKeyTag(keyInput);

  function apply(bpm: number | null, key: MusicalKey | null, source: string) {
    setCorrection({ bpm, key, source });
    setCopyFeedback("");
  }

  async function analyze() {
    if (!track || track.duration < minimumMusicSeconds) {
      throw new Error("Selecciona un audio de al menos seis segundos.");
    }
    const needsLocal = track.duration > browserMusicLimits.seconds || track.file.size > browserMusicLimits.mib * MiB;
    const analysis: MusicAnalysis = needsLocal
      ? await (await media("music-info", track.file)).json()
      : await analyzeInBrowser(track.file);
    setResult(analysis);
    setCorrection(undefined);
    setBpmInput("");
    setKeyInput("");
    setSelectedBpm(undefined);
    setUseAlternate(false);
    setCopyFeedback("");
    return "Análisis listo.";
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyFeedback("Copiado al portapapeles.");
    } catch {
      setCopyFeedback("El navegador bloqueó la copia. Puedes seleccionar el resultado o enviarlo a DROPKIT.");
    }
  }

  return <div className={hasDetails ? "release-layout keyscan-layout has-analysis" : "release-layout keyscan-layout"}>
    <div className="stack">
      <Panel title="Analizar un beat">
        <FilePicker label="Audio para KEYSCAN" kind="audio" file={track?.file} disabled={job.busy}
          limit={localMedia ? limits.audio : Math.min(limits.audio, browserMusicLimits.mib)}
          durationLimit={localMedia ? limits.duration : Math.min(limits.duration, browserMusicLimits.seconds)}
          onFile={(file, duration) => {
            setTrack({ file, duration: duration ?? 0 });
            setResult(undefined);
            setCorrection(undefined);
            setSelectedBpm(undefined);
            setUseAlternate(false);
            setBpmInput("");
            setKeyInput("");
            setCopyFeedback("");
          }} />
        <div className="actions">
          <button type="button" className="primary" disabled={!track || job.busy}
            onClick={() => job.run("Buscando pulso y tonalidad…", analyze)}>Analizar audio</button>
        </div>
        {!localMedia && <small>Para audios más largos o pesados, usa SIGNATURE en tu PC.</small>}
        <Status {...job} />
      </Panel>
    </div>

    {hasDetails && <Panel title="BPM y tonalidad">
        <dl className="keyscan-results">
          <div>
            <dt>Tempo</dt>
            <dd>{tempo !== null ? <><strong>{tempo}</strong><span>BPM</span></> : "Sin pulso claro"}</dd>
            {bpmSource ? <small>{bpmSource}</small> : result?.tempo && <small>Estimación {result.tempo.stability}</small>}
          </div>
          <div>
            <dt>Tonalidad</dt>
            <dd>{key ? <><strong>{keyLabel(key)}</strong><span>{camelotLabel(key)}</span></> : "Sin tonalidad clara"}</dd>
            {keySource ? <small>{keySource}</small> : result?.key && <small>{useAlternate ? "Alternativa tonal" : "Estimación " + result.key.stability}</small>}
          </div>
        </dl>
        {!correction && detectedTempo && <div className="actions keyscan-options" role="group" aria-label="Interpretación del tempo">
          {([
            ["Mitad", Math.round(detectedTempo.bpm * 5) / 10],
            ["Detectado", detectedTempo.bpm],
            ["Doble", Math.round(detectedTempo.bpm * 20) / 10],
            ...(detectedTempo.alternateBpm ? [["Otro pulso", detectedTempo.alternateBpm]] as const : []),
          ] as const).map(([label, value]) => <button key={label} type="button" aria-pressed={value === estimatedBpm}
            onClick={() => { setSelectedBpm(value); setCopyFeedback(""); }}>{label} · {value}</button>)}
        </div>}
        {!correction && result?.key && result.alternateKey && <div className="actions keyscan-options" role="group" aria-label="Seleccionar tonalidad">
          <button type="button" aria-pressed={!useAlternate} onClick={() => { setUseAlternate(false); setCopyFeedback(""); }}>{keyLabel(result.key)}</button>
          <button type="button" aria-pressed={useAlternate} onClick={() => { setUseAlternate(true); setCopyFeedback(""); }}>
            Alternativa · {keyLabel(result.alternateKey)}
          </button>
        </div>}
        {result && filenameLabel && <div className="keyscan-reference">
          <p><strong>Nombre del archivo</strong> · {filenameLabel}</p>
          {differsFromName && <p>El análisis de audio y el nombre dan valores distintos.</p>}
          <button type="button" onClick={() => apply(filenameBpm, filenameKey, "Del nombre del archivo")}>Usar datos del nombre</button>
        </div>}
        <details className="disclosure">
          <summary>Corregir BPM o tonalidad</summary>
          <div className="row">
            <Field label="BPM confirmado"><input inputMode="decimal" placeholder={estimatedBpm ? String(estimatedBpm) : "Ej. 108"} value={bpmInput} onChange={event => setBpmInput(event.target.value)} /></Field>
            <Field label="Tonalidad confirmada"><input placeholder="Ej. D menor" value={keyInput} onChange={event => setKeyInput(event.target.value)} /></Field>
          </div>
          <small role="status">{bpmInput.trim() && !validBpm ? "Introduce un BPM entre 20 y 400." :
            keyInput.trim() && !manualKey ? "Usa una nota de A a G y el modo mayor o menor." : ""}</small>
          <div className="actions">
            <button type="button" disabled={Boolean((bpmInput.trim() && !validBpm) || (keyInput.trim() && !manualKey) || (!validBpm && !manualKey))}
              onClick={() => apply(validBpm ? bpm : null, manualKey, "Confirmado por ti")}>Aplicar corrección</button>
          </div>
        </details>
        {correction && result && <div className="actions">
          <button type="button" onClick={() => { setCorrection(undefined); setCopyFeedback(""); }}>Volver al análisis de audio</button>
        </div>}
        {result?.tempo?.varies && <p>El pulso detectado no se repite con la misma claridad en todos los fragmentos.</p>}
        {result?.keyVaries && <p>Distintas partes del audio apuntan a tonalidades diferentes.</p>}
        {tempo === null && !key && <p>Prueba con un fragmento que tenga percusión o una progresión armónica más definida.</p>}
        <div className="actions">
          <button type="button" disabled={tempo === null} onClick={() => copy(String(tempo))}>Copiar BPM</button>
          <button type="button" disabled={!key} onClick={() => key && copy(keyTag(key))}>Copiar tonalidad</button>
          <button type="button" disabled={!track || (tempo === null && !key)}
            onClick={() => track && send({ file: track.file, bpm: tempo === null ? "" : String(tempo), key: key ? keyTag(key) : "", source: [...new Set([bpmSource, keySource].filter(Boolean))].join(" · ") || undefined })}>Llevar a DROPKIT</button>
        </div>
        {copyFeedback && <p role="status">{copyFeedback}</p>}
        {track && result && track.duration > result.secondsAnalyzed + 1 && <p>Muestra analizada: {result.secondsAnalyzed} s repartidos en el archivo.</p>}
      {result?.chroma.length ? <details className="disclosure"><summary>Ver perfil de notas</summary>
        <div className="keyscan-chroma" role="img" aria-label="Presencia relativa de cada nota">
          {result.chroma.map((value, index) => (
            <div key={notes[index]} className={index === key?.root ? "keyscan-tonic" : undefined}
              title={notes[index] + " · " + Math.round(value * 100) + " de 100"}>
              <span style={{ height: Math.max(3, value * 100) + "%" }} /><small>{notes[index]}</small>
            </div>
          ))}
        </div>
      </details> : null}
    </Panel>}
  </div>;
}
