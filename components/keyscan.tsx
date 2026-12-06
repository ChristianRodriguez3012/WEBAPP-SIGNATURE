"use client";

import { useState } from "react";
import { analyzeInBrowser } from "../lib/browser-music";
import { extractName } from "../lib/fields";
import { media } from "../lib/client-media";
import { MiB, type defaults } from "../lib/limits";
import {
  browserMusicLimits, camelotLabel, keyLabel, keyTag, minimumMusicSeconds, notes, parseKeyTag, tempoWeights,
  type MusicAnalysis, type MusicalKey,
} from "../lib/music-analysis";
import type { BeatGridInput } from "../lib/beat-grid";
import { KeyscanIcon } from "./keyscan-icons";
import { KeyscanMetronome, type TempoTrial } from "./keyscan-metronome";
import { Field, FilePicker, Status, useJob } from "./common";

export type MusicTransfer = { file: File; bpm: string; key: string; source?: string };

export function Keyscan({ limits, localMedia, send, openChopper, openHarmony }: {
  limits: typeof defaults; localMedia: boolean; send: (track: MusicTransfer) => void; openChopper: (input: BeatGridInput) => void; openHarmony: (input: BeatGridInput) => void;
}) {
  const [track, setTrack] = useState<{ file: File; duration: number }>();
  const [result, setResult] = useState<MusicAnalysis>();
  const [selectedBpm, setSelectedBpm] = useState<number>();
  const [selectedKey, setSelectedKey] = useState<MusicalKey>();
  const [correction, setCorrection] = useState<{ bpm: number | null; key: MusicalKey | null; source: string }>();
  const [bpmInput, setBpmInput] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [copyFeedback, setCopyFeedback] = useState("");
  const job = useJob();
  const detectedTempo = result?.tempo;
  const estimatedBpm = selectedBpm ?? detectedTempo?.bpm ?? null;
  const estimatedKey = selectedKey ?? result?.key;
  const filename = track && extractName(track.file.name);
  const filenameBpm = filename?.bpm ? Number(filename.bpm) : null;
  const filenameKey = parseKeyTag(filename?.key ?? "");
  const filenameLabel = [filenameBpm && filenameBpm + " BPM", filenameKey && keyLabel(filenameKey)].filter(Boolean).join(" · ");
  const tempo = correction?.bpm ?? estimatedBpm ?? filenameBpm;
  const key = correction?.key ?? estimatedKey ?? filenameKey;
  const audioTempos = detectedTempo?.evidence?.map(candidate => candidate.bpm) ??
    [detectedTempo?.bpm, detectedTempo?.alternateBpm];
  const trials: TempoTrial[] = (detectedTempo?.evidence ?? []).map((candidate, index) => ({
    bpm: candidate.bpm, start: candidate.offset, label: index ? "Otro pulso del audio" : "Detectado",
  }));
  const trialBase = detectedTempo?.bpm ?? filenameBpm;
  if (trialBase) {
    const start = trials[0]?.start;
    for (const [factor, label] of [[1, "Del nombre"], [0.5, "Mitad"], [2 / 3, "× ⅔"], [1.5, "× 1,5"], [2, "Doble"]] as const) {
      const value = Math.round(trialBase * factor * 1000) / 1000;
      if (value >= 20 && value <= 400 && !trials.some(option => Math.abs(option.bpm - value) < 0.5)) {
        trials.push({ bpm: value, label, start });
      }
    }
  }
  const bpmSource = correction?.bpm != null ? correction.source
    : selectedBpm != null && !audioTempos.includes(selectedBpm) ? "Ajuste manual del tempo"
    : estimatedBpm === null && filenameBpm ? "Del nombre del archivo" : "";
  const keySource = correction?.key ? correction.source : !estimatedKey && filenameKey ? "Del nombre del archivo" : "";
  const hasDetails = Boolean(result || filenameLabel || correction);
  const differsFromName = result && (
    (filenameBpm && detectedTempo && Math.abs(filenameBpm - detectedTempo.bpm) > 1) ||
    (filenameKey && result.key && keyTag(filenameKey) !== keyTag(result.key))
  );
  const methods = result?.keyMethods;
  const candidates = [result?.key, result?.alternateKey, ...(methods ?? []).flatMap(method => method.candidates.slice(0, method.tied ? 2 : 1))];
  const distinctCandidates = [...new Map(candidates.filter((candidate): candidate is MusicalKey => Boolean(candidate))
    .map(candidate => [keyTag(candidate), candidate])).values()];
  const votes = new Map<string, number>();
  for (const method of methods ?? []) {
    if (method.candidates.length && !method.tied) {
      const label = keyLabel(method.candidates[0]);
      votes.set(label, (votes.get(label) ?? 0) + 1);
    }
  }
  const voteRanking = [...votes].sort((left, right) => right[1] - left[1]);
  const mostRepeated = voteRanking[0] && voteRanking[0][1] > (voteRanking[1]?.[1] ?? 0)
    ? voteRanking[0] : undefined;
  const voteSummary = mostRepeated
    ? mostRepeated[0] + " · " + mostRepeated[1] + " de " + methods?.length + " métodos"
    : voteRanking.length ? "Empate entre los candidatos más repetidos" : "Sin candidato claro";
  const verdict = result?.key
    ? keyLabel(result.key) + " (" + camelotLabel(result.key) + ") · estimación " + result.key.stability
    : "Sin tonalidad clara";
  const methodSummary = (method: NonNullable<MusicAnalysis["keyMethods"]>[number]) =>
    method.candidates.length
      ? method.candidates.map(keyLabel).join(" / ") + (method.tied ? " · empate" : "")
      : "Sin candidato claro";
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
    if (needsLocal && !/\.(wav|mp3|flac)$/i.test(track.file.name)) {
      throw new Error("Para archivos largos o pesados, usa WAV, MP3 o FLAC.");
    }
    const analysis: MusicAnalysis = needsLocal
      ? await (await media("music-info", track.file)).json()
      : await analyzeInBrowser(track.file);
    setResult(analysis);
    setCorrection(undefined);
    setBpmInput("");
    setKeyInput("");
    setSelectedBpm(undefined);
    setSelectedKey(undefined);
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

  return <div className="keyscan-layout">
    <p className="keyscan-next" aria-live="polite"><KeyscanIcon name="scan" />
      {job.busy ? "Buscando pulso y tonalidad…" : !track ? "Para empezar, carga un archivo de audio." :
        !result ? "Ahora pulsa Analizar para obtener el BPM y la tonalidad." :
          correction?.source === "Elegido con metrónomo" ? "BPM elegido. Puedes copiarlo o llevarlo a DROPKIT." :
          detectedTempo ? "Reproduce el audio y activa el metrónomo para comprobar el tempo." :
            "Revisa el resultado. Puedes volver a analizar o probar otro fragmento."}</p>
    <section className="keyscan-source" aria-label="Archivo de audio">
      <h2>Audio</h2>
      <div className="keyscan-upload">
        <FilePicker label="Audio para KEYSCAN" kind="music" file={track?.file} disabled={job.busy}
          limit={localMedia ? limits.audio : Math.min(limits.audio, browserMusicLimits.mib)}
          durationLimit={localMedia ? limits.duration : Math.min(limits.duration, browserMusicLimits.seconds)}
          onFile={(file, duration) => {
            setTrack({ file, duration: duration ?? 0 });
            setResult(undefined);
            setCorrection(undefined);
            setSelectedBpm(undefined);
            setSelectedKey(undefined);
            setBpmInput("");
            setKeyInput("");
            setCopyFeedback("");
          }} />
        <div className="keyscan-upload-action">
          <button type="button" className="primary keyscan-icon-label" aria-label="Analizar audio" disabled={!track || job.busy}
            onClick={() => job.run("Buscando pulso y tonalidad…", analyze)}><KeyscanIcon name="scan" /> Analizar</button>
        </div>
        {!localMedia && <small>Para audios más largos o pesados, usa SIGNATURE en tu PC.</small>}

      </div>
      <Status {...job} />
    </section>
    {track && <KeyscanMetronome key={track.file.name + track.file.lastModified + track.file.size}
      file={track.file} bpm={tempo} trials={trials} audioStart={result?.audioStart ?? 0} waveform={result?.waveform}
      openChopper={openChopper} openHarmony={openHarmony}
      confirm={bpm => apply(bpm, correction?.key ?? null, "Elegido con metrónomo")} />}
      {hasDetails && <section className="keyscan-output" aria-label="BPM y tonalidad">
        <h2>Resultado</h2>
        <dl className="keyscan-results">
          <div>
            <dt>Tempo</dt>
            <dd>{tempo !== null ? <><strong>{tempo}</strong><span>BPM</span></> : "Sin pulso claro"}</dd>
            {bpmSource ? <small>{bpmSource}</small> : result?.tempo && <small>Estimación {result.tempo.stability}</small>}
          </div>
          <div>
            <dt>Tonalidad</dt>
            <dd>{key ? <><strong>{keyLabel(key)}</strong><span>{camelotLabel(key)}</span></> : "Sin tonalidad clara"}</dd>
            {keySource ? <small>{keySource}</small> : result?.key && <small>{selectedKey ? "Candidato del análisis" : "Estimación " + result.key.stability}</small>}
          </div>
        </dl>
        {result?.tempo?.varies && <p>El pulso detectado no se repite con la misma claridad en todos los fragmentos.</p>}
        {result?.keyVaries && <p>Distintas partes del audio apuntan a tonalidades diferentes.</p>}
        {tempo === null && !key && <p>Prueba con un fragmento que tenga percusión o una progresión armónica más definida.</p>}
        <div className="actions keyscan-output-actions">
          <button type="button" className="keyscan-icon" aria-label="Copiar BPM" title="Copiar BPM" disabled={tempo === null} onClick={() => copy(String(tempo))}><KeyscanIcon name="copy" /><span>BPM</span></button>
          <button type="button" className="keyscan-icon" aria-label="Copiar tonalidad" title="Copiar tonalidad" disabled={!key} onClick={() => key && copy(keyTag(key))}><KeyscanIcon name="copy" /><span>Key</span></button>
          <button type="button" className="keyscan-icon-label" disabled={!track || !/\.(wav|mp3)$/i.test(track.file.name) || (tempo === null && !key)}
            onClick={() => track && send({ file: track.file, bpm: tempo === null ? "" : String(tempo), key: key ? keyTag(key) : "", source: [...new Set([bpmSource, keySource].filter(Boolean))].join(" · ") || undefined })}><KeyscanIcon name="send" /> Llevar a DROPKIT</button>
        </div>
        {track && !/\.(wav|mp3)$/i.test(track.file.name) && <small>DROPKIT acepta WAV y MP3. Puedes usar el WAV exportado desde el metrónomo.</small>}
        {copyFeedback && <p role="status">{copyFeedback}</p>}
      </section>}
      {hasDetails && <details className="disclosure keyscan-secondary">
        <summary>Ajustar resultado</summary>
        {!correction && detectedTempo && <div className="actions keyscan-options" role="group" aria-label="Interpretación del tempo">
          {([
            ["Mitad", Math.round(detectedTempo.bpm * 5) / 10],
            ["Detectado", detectedTempo.bpm],
            ["Doble", Math.round(detectedTempo.bpm * 20) / 10],
            ...(detectedTempo.evidence?.slice(1).map(candidate => ["Otro pulso", candidate.bpm] as const) ??
              (detectedTempo.alternateBpm ? [["Otro pulso", detectedTempo.alternateBpm]] as const : [])),
          ] as const).map(([label, value]) => <button key={label + value} type="button" aria-pressed={value === estimatedBpm}
            onClick={() => { setSelectedBpm(value); setCopyFeedback(""); }}>{label} · {value}</button>)}
        </div>}
        {!correction && detectedTempo && <details className="disclosure">
          <summary>Probar relación 3:2</summary>
          <p>Estas opciones se calculan a partir del tempo detectado. Comprueba cuál encaja al escuchar el beat.</p>
          <div className="actions keyscan-options">
            {([
              ["× 1,5", Math.round(detectedTempo.bpm * 15) / 10],
              ["× ⅔", Math.round(detectedTempo.bpm * 20 / 3) / 10],
            ] as const).filter(([, value]) => !audioTempos.includes(value)).map(([label, value]) =>
              <button key={label} type="button" aria-pressed={estimatedBpm === value}
                onClick={() => { setSelectedBpm(value); setCopyFeedback(""); }}>{label} · {value} BPM</button>)}
          </div>
        </details>}
        {!correction && distinctCandidates.length > 1 && <div className="actions keyscan-options" role="group" aria-label="Seleccionar tonalidad">
          {distinctCandidates.map((candidate, index) => <button key={keyTag(candidate)} type="button"
            aria-pressed={estimatedKey ? keyTag(candidate) === keyTag(estimatedKey) : false}
            onClick={() => { setSelectedKey(index ? candidate : undefined); setCopyFeedback(""); }}>
            {index ? "Alternativa · " : ""}{keyLabel(candidate)}
          </button>)}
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
          <button type="button" onClick={() => { setCorrection(undefined); setSelectedKey(undefined); setCopyFeedback(""); }}>Volver al análisis de audio</button>
        </div>}
      </details>}
      {result && <details className="disclosure keyscan-secondary">
        <summary>Detalles del análisis</summary>
        {detectedTempo?.evidence && <details className="disclosure keyscan-methods">
          <summary>Ver cómo se calculó el BPM</summary>
          <p>Los puntos miden el apoyo de cada señal. La rejilla de cuatro tiempos aporta cuando hay acentos repetidos.</p>
          {detectedTempo.evidence.map(candidate => <div key={candidate.bpm}>
            <h3>{candidate.bpm} BPM · {Math.round(candidate.score * 100)} puntos</h3>
            <dl>
              {([
                ["Repetición de ataques", "attacks"],
                ["Graves y medios (kick/caja)", "drums"],
                ["Acentos de cuatro tiempos", "bars"],
                ["Acuerdo entre fragmentos", "segments"],
              ] as const).map(([label, method]) => <div key={method}>
                <dt>{label}</dt><dd>{(candidate[method] * tempoWeights[method] * 100).toFixed(1)} de {Math.round(tempoWeights[method] * 100)} pts</dd>
              </div>)}
            </dl>
          </div>)}
        </details>}
        {track && result && track.duration > result.secondsAnalyzed + 1 && <p>Muestra analizada: {result.secondsAnalyzed} s repartidos en el archivo.</p>}
        {methods && <details className="disclosure keyscan-methods">
          <summary>Ver análisis por método</summary>
          <dl>
            {methods.map(method => <div key={method.name}>
              <dt>{method.name}</dt><dd>{methodSummary(method)}</dd>
            </div>)}
            {result?.keyBass != null && <div><dt>Nota grave más repetida</dt><dd>{notes[result.keyBass]}</dd></div>}
          </dl>
          <p><strong>Más repetida:</strong> {voteSummary}</p>
          <p><strong>Veredicto combinado:</strong> {verdict}</p>
          {result?.alternateKey && <p><strong>Alternativa:</strong> {keyLabel(result.alternateKey)}</p>}
          <small>El veredicto combina los perfiles, el bajo y la coincidencia entre fragmentos. Los dos perfiles usan las mismas notas del audio.</small>
          <div className="actions"><button type="button" onClick={() => copy([
            ...methods.map(method => method.name + ": " + methodSummary(method)),
            ...(result?.keyBass != null ? ["Nota grave más repetida: " + notes[result.keyBass]] : []),
            "Más repetida: " + voteSummary,
            "Veredicto combinado: " + verdict,
            ...(result?.alternateKey ? ["Alternativa: " + keyLabel(result.alternateKey)] : []),
          ].join("\n"))}>Copiar informe tonal</button></div>
        </details>}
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
      </details>}
  </div>;
}
