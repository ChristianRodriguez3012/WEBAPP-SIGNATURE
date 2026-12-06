"use client";

import { useState } from "react";
import type { BeatGridInput } from "../lib/beat-grid";
import { basename, download } from "../lib/client-media";
import { bassMidi } from "../lib/grid-midi";
import { bassBars, bassLabel, type BassNote } from "../lib/harmony-bass";
import { Field, Panel, Status, useBlobUrl, useJob } from "./common";
import { KeyscanWaveform } from "./keyscan-waveform";

export function Harmony({ input, openKeyscan }: { input?: BeatGridInput; openKeyscan: () => void }) {
  if (!input) return <Panel title="Prepara la rejilla en KEYSCAN">
    <p>Analiza el audio, activa el metrónomo y el modo inteligente y elige «Abrir en HARMONY» para usar sus marcas de compás.</p>
    <button type="button" className="primary" onClick={openKeyscan}>Ir a KEYSCAN</button>
  </Panel>;
  return <BassEditor input={input} />;
}

function BassEditor({ input }: { input: BeatGridInput }) {
  const [from, setFrom] = useState(0);
  const [result, setResult] = useState<{ notes: BassNote[]; preview?: Blob }>();
  const job = useJob();
  const preview = useBlobUrl(result?.preview);
  const last = Math.min(input.marks.length - 1, from + bassBars);
  const steps = (last - from) * input.meter * 4;
  const seconds = input.marks[from];
  const bpm = Math.round(input.bpm * 1000) / 1000;

  function select(index: number) {
    setFrom(index);
    setResult(undefined);
  }

  async function analyze() {
    const { detectBassInBrowser, previewBass } = await import("../lib/browser-harmony");
    const notes = await detectBassInBrowser(input.file, input.marks.slice(from, last + 1), input.meter);
    setResult({ notes, preview: notes.length ? previewBass(notes, bpm, steps) : undefined });
    return notes.length ? "Escucha el bajo antes de exportar." : "No se encontraron notas graves claras en este tramo.";
  }

  return <div className="chopper-workspace">
    <p className="keyscan-next">Elige desde qué compás detectar la línea de bajo.</p>
    <Panel title="Tramo de audio">
      <p className="filename">{input.file.name}</p>
      <KeyscanWaveform waveform={input.waveform} position={seconds} duration={input.duration}
        start={input.marks[0]} audioStart={0} meter={1} grid={input.marks} active={false} seek={time => {
          if (job.busy) return;
          const closest = input.marks.slice(0, -1).reduce((best, mark, index) =>
            Math.abs(mark - time) < Math.abs(input.marks[best] - time) ? index : best, 0);
          select(closest);
        }} />
      <Field label="Compás inicial"><select value={from} disabled={job.busy} onChange={event => select(Number(event.target.value))}>
        {input.marks.slice(0, -1).map((mark, index) =>
          <option key={index} value={index}>Compás {index + 1} · {mark.toFixed(3)} s</option>)}
      </select></Field>
      <small>{last - from} compases · {input.meter}/4 · salida a {bpm} BPM</small>
      <div className="actions">
        <button type="button" className="primary" disabled={job.busy} onClick={() => void job.run("Buscando notas del bajo…", analyze)}>Detectar bajo</button>
      </div>
      <Status {...job} />
    </Panel>
    <Panel title="Línea de bajo">
      {result?.notes.length ? <>
        <audio controls preload="metadata" src={preview} aria-label="Escuchar línea de bajo" />
        <p>{result.notes.length} notas sostenidas · rejilla de 1/16</p>
        <div className="actions">
          <button type="button" className="primary" disabled={job.busy} onClick={() =>
            download(new Blob([bassMidi(result.notes, bpm, input.meter, steps)], { type: "audio/midi" }),
              basename(input.file.name) + "-bajo-" + (from + 1) + ".mid")}>Descargar MIDI de bajo</button>
        </div>
        <details className="disclosure"><summary>Ver notas detectadas</summary>
          <ul className="records harmony-notes">
            {result.notes.map(note => <li key={note.step}>
              <strong>{bassLabel(note.midi)}</strong>
              <small>Compás {from + 1 + Math.floor(note.step / (input.meter * 4))} · {note.length} × 1/16</small>
            </li>)}
          </ul>
        </details>
      </> : <p>{result ? "Prueba otro tramo con un bajo más definido." : "Detecta el bajo para escucharlo y exportarlo en MIDI."}</p>}
    </Panel>
  </div>;
}
