"use client";

import { useState } from "react";
import { analyzeInBrowser } from "../lib/browser-music";
import { media } from "../lib/client-media";
import { MiB, type defaults } from "../lib/limits";
import {
  browserMusicLimits, camelotLabel, keyLabel, keyTag, minimumMusicSeconds, notes,
  type MusicAnalysis,
} from "../lib/music-analysis";
import { FilePicker, Panel, Status, useJob } from "./common";

export type MusicTransfer = { file: File; bpm: string; key: string };

export function Keyscan({ limits, localMedia, send }: {
  limits: typeof defaults; localMedia: boolean; send: (track: MusicTransfer) => void;
}) {
  const [track, setTrack] = useState<{ file: File; duration: number }>();
  const [result, setResult] = useState<MusicAnalysis>();
  const [tempoScale, setTempoScale] = useState(1);
  const [useAlternate, setUseAlternate] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState("");
  const job = useJob();
  const detectedTempo = result?.tempo;
  const tempo = detectedTempo ? Math.round(detectedTempo.bpm * tempoScale * 10) / 10 : null;
  const key = useAlternate ? result?.alternateKey : result?.key;

  async function analyze() {
    if (!track || track.duration < minimumMusicSeconds) {
      throw new Error("Selecciona un audio de al menos seis segundos.");
    }
    const needsLocal = track.duration > browserMusicLimits.seconds || track.file.size > browserMusicLimits.mib * MiB;
    const analysis: MusicAnalysis = needsLocal
      ? await (await media("music-info", track.file)).json()
      : await analyzeInBrowser(track.file);
    setResult(analysis);
    setTempoScale(1);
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

  return <div className="release-layout keyscan-layout">
    <div className="stack">
      <Panel title="Analizar un beat">
        <FilePicker label="Audio para KEYSCAN" kind="audio" file={track?.file} disabled={job.busy}
          limit={localMedia ? limits.audio : Math.min(limits.audio, browserMusicLimits.mib)}
          durationLimit={localMedia ? limits.duration : Math.min(limits.duration, browserMusicLimits.seconds)}
          onFile={(file, duration) => {
            setTrack({ file, duration: duration ?? 0 });
            setResult(undefined);
            setCopyFeedback("");
          }} />
        <div className="actions">
          <button type="button" className="primary" disabled={!track || job.busy}
            onClick={() => job.run("Buscando pulso y tonalidad…", analyze)}>Analizar audio</button>
        </div>
        <p>El análisis busca el pulso y las notas que dominan en el audio. Funciona sin API ni cuenta.</p>
        {!localMedia && <p>Para archivos más largos o pesados, abre SIGNATURE en tu PC.</p>}
        <Status {...job} />
      </Panel>
      {result?.chroma.length ? <Panel title="Perfil de notas">
        <div className="keyscan-chroma" role="img" aria-label="Presencia relativa de cada nota">
          {result.chroma.map((value, index) => (
            <div key={notes[index]} className={index === key?.root ? "keyscan-tonic" : undefined}
              title={notes[index] + " · " + Math.round(value * 100) + " de 100"}>
              <span style={{ height: Math.max(3, value * 100) + "%" }} /><small>{notes[index]}</small>
            </div>
          ))}
        </div>
      </Panel> : null}
    </div>

    <Panel title="BPM y tonalidad">
      {result ? <>
        <dl className="keyscan-results">
          <div>
            <dt>Tempo</dt>
            <dd>{tempo !== null ? <><strong>{tempo}</strong><span>BPM</span></> : "Sin pulso claro"}</dd>
            {result.tempo && <small>Estimación {result.tempo.stability}</small>}
          </div>
          <div>
            <dt>Tonalidad</dt>
            <dd>{key ? <><strong>{keyLabel(key)}</strong><span>{camelotLabel(key)}</span></> : "Sin tonalidad clara"}</dd>
            {result.key && <small>{useAlternate ? "Alternativa tonal" : "Estimación " + result.key.stability}</small>}
          </div>
        </dl>
        {detectedTempo && <div className="actions keyscan-options" role="group" aria-label="Interpretación del tempo">
          {[0.5, 1, 2].map(scale => <button key={scale} type="button" aria-pressed={scale === tempoScale}
            onClick={() => { setTempoScale(scale); setCopyFeedback(""); }}>
            {scale === 0.5 ? "Mitad" : scale === 1 ? "Detectado" : "Doble"} · {Math.round(detectedTempo.bpm * scale * 10) / 10}
          </button>)}
        </div>}
        {result.key && result.alternateKey && <div className="actions keyscan-options" role="group" aria-label="Seleccionar tonalidad">
          <button type="button" aria-pressed={!useAlternate} onClick={() => { setUseAlternate(false); setCopyFeedback(""); }}>{keyLabel(result.key)}</button>
          <button type="button" aria-pressed={useAlternate} onClick={() => { setUseAlternate(true); setCopyFeedback(""); }}>
            Alternativa · {keyLabel(result.alternateKey)}
          </button>
        </div>}
        {tempo === null && !key && <p>Prueba con un fragmento que tenga percusión o una progresión armónica más definida.</p>}
        <div className="actions">
          <button type="button" disabled={tempo === null} onClick={() => copy(String(tempo))}>Copiar BPM</button>
          <button type="button" disabled={!key} onClick={() => key && copy(keyTag(key))}>Copiar tonalidad</button>
          <button type="button" disabled={!track || (tempo === null && !key)}
            onClick={() => track && send({ file: track.file, bpm: tempo === null ? "" : String(tempo), key: key ? keyTag(key) : "" })}>Llevar a DROPKIT</button>
        </div>
        {copyFeedback && <p role="status">{copyFeedback}</p>}
        {track && track.duration > result.secondsAnalyzed + 1 && <p>Muestra analizada: {result.secondsAnalyzed} s repartidos en el archivo.</p>}
      </> : <p>Selecciona un audio y pulsa «Analizar audio» para ver la estimación.</p>}
    </Panel>
  </div>;
}
