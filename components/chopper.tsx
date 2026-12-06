"use client";

import { useRef, useState } from "react";
import type { Waveform } from "../lib/beat-grid";
import { basename, download } from "../lib/client-media";
import { Field, Panel, Status, useBlobUrl, useJob } from "./common";
import { KeyscanWaveform } from "./keyscan-waveform";

export type ChopperInput = {
  file: File; marks: number[]; bpm: number; meter: number; duration: number; waveform: Waveform;
};

export function Chopper({ input, openKeyscan }: { input?: ChopperInput; openKeyscan: () => void }) {
  if (!input) return <Panel title="Prepara la rejilla en KEYSCAN">
    <p>Analiza el audio, activa los dos metrónomos y pulsa «Abrir en CHOPPER». Así llegarás con el archivo y sus marcas de compás listos para revisar.</p>
    <button type="button" className="primary" onClick={openKeyscan}>Ir a KEYSCAN</button>
  </Panel>;
  return <ChopperSession input={input} openKeyscan={openKeyscan} />;
}

function ChopperSession({ input, openKeyscan }: { input: ChopperInput; openKeyscan: () => void }) {
  const [marks, setMarks] = useState(input.marks);
  const [target, setTarget] = useState(String(Math.round(input.bpm * 2) / 2));
  const [selected, setSelected] = useState(0);
  const [position, setPosition] = useState(input.marks[0]);
  const [markInput, setMarkInput] = useState("");
  const [feedback, setFeedback] = useState("");
  const [rendered, setRendered] = useState<{ blob: Blob; duration: number }>();
  const original = useRef<HTMLAudioElement>(null);
  const adjusted = useRef<HTMLAudioElement>(null);
  const originalUrl = useBlobUrl(input.file);
  const adjustedUrl = useBlobUrl(rendered?.blob);
  const job = useJob();
  const bpm = Number(target.trim().replace(",", "."));
  const validTempo = Number.isFinite(bpm) && bpm >= 20 && bpm <= 400;
  const bar = 60 * input.meter / bpm;
  const mark = marks[selected];
  const next = marks[selected + 1];
  const stretch = validTempo && next != null ? (bar / (next - mark) - 1) * 100 : null;

  function moveMark(value: number) {
    const before = marks[selected - 1];
    if (!Number.isFinite(value) || value < (before == null ? 0 : before + 0.08) ||
        value > (next == null ? input.duration : next - 0.08)) {
      setFeedback("La marca debe quedar dentro del audio y respetar las marcas vecinas.");
      return;
    }
    setMarks(current => current.map((time, index) => index === selected ? value : time));
    setMarkInput("");
    setPosition(value);
    setFeedback("");
    setRendered(undefined);
  }

  function selectMark(index: number) {
    setSelected(index);
    setPosition(marks[index]);
    setMarkInput("");
    setFeedback("");
  }

  async function listen(player: HTMLAudioElement | null, time: number) {
    if (!player) return;
    try {
      player.currentTime = Math.max(0, time - 0.35);
      await player.play();
      setFeedback("");
    } catch {
      setFeedback("No se pudo iniciar la escucha. Prueba el control de reproducción.");
    }
  }

  async function render() {
    if (!validTempo) throw new Error("Elige un BPM entre 20 y 400.");
    original.current?.pause();
    adjusted.current?.pause();
    const { renderChopper } = await import("../lib/browser-chopper");
    setRendered(await renderChopper(input.file, marks, bpm, input.meter));
    return "Copia lista. Compara la marca antes de descargar.";
  }

  return <div className="chopper-workspace">
    <p className="keyscan-next">{rendered ? "Escucha el resultado en la marca elegida y descarga el WAV." :
      "Revisa las marcas de KEYSCAN y prepara una copia a tempo fijo."}</p>
    <Panel title="Rejilla de origen">
      <p className="filename">{input.file.name}</p>
      <KeyscanWaveform waveform={input.waveform} position={position} duration={input.duration}
        start={marks[0]} audioStart={0} meter={1} grid={marks} active={false} seek={time => {
          const closest = marks.reduce((best, value, index) => Math.abs(value - time) < Math.abs(marks[best] - time) ? index : best, 0);
          selectMark(closest);
        }} />
      <div className="row">
        <Field label="Compás"><select value={selected} disabled={job.busy} onChange={event => selectMark(Number(event.target.value))}>
          {marks.map((time, index) => <option key={index} value={index}>Compás {index + 1} · {time.toFixed(3)} s</option>)}
        </select></Field>
        <Field label="Posición de la marca (s)"><input inputMode="decimal" disabled={job.busy}
          value={markInput} placeholder={mark.toFixed(3)} onChange={event => setMarkInput(event.target.value)} /></Field>
      </div>
      <div className="actions">
        <button type="button" disabled={job.busy || !markInput.trim()} onClick={() => moveMark(Number(markInput.trim().replace(",", ".")))}>Mover marca</button>
        <button type="button" disabled={job.busy} onClick={() => moveMark(Number((mark - 0.01).toFixed(3)))}>−10 ms</button>
        <button type="button" disabled={job.busy} onClick={() => moveMark(Number((mark + 0.01).toFixed(3)))}>+10 ms</button>
        <button type="button" disabled={job.busy} onClick={() => {
          setMarks(input.marks); setPosition(input.marks[selected]); setMarkInput(""); setFeedback(""); setRendered(undefined);
        }}>Restaurar marcas</button>
      </div>
      {stretch != null && <p className={Math.abs(stretch) >= 12 ? "error" : undefined}>
        Ajuste del tramo {stretch >= 0 ? "+" : ""}{stretch.toFixed(1)}%{Math.abs(stretch) >= 12 ? " · Escucha la unión antes de exportar." : ""}</p>}
      <div className="actions"><button type="button" onClick={() => void listen(original.current, mark)}>Escuchar original en la marca</button></div>
      <audio controls preload="metadata" ref={original} src={originalUrl} aria-label="Escucha original de CHOPPER"
        onTimeUpdate={event => setPosition(event.currentTarget.currentTime)} />
    </Panel>
    <Panel title="Copia a tempo fijo">
      <Field label="BPM objetivo"><input inputMode="decimal" value={target} disabled={job.busy} onChange={event => {
        setTarget(event.target.value); setRendered(undefined);
      }} /></Field>
      <small>{input.meter}/4 · BPM probado en KEYSCAN {input.bpm.toFixed(2)}</small>
      <div className="actions">
        <button type="button" className="primary" disabled={job.busy || !validTempo}
          onClick={() => void job.run("Ajustando la duración de los compases…", render)}>Preparar copia</button>
        <button type="button" onClick={openKeyscan}>Volver a KEYSCAN</button>
      </div>
      <Status {...job} />
      {feedback && <p role="status">{feedback}</p>}
      {rendered && <>
        <div className="actions">
          <button type="button" disabled={!adjustedUrl} onClick={() => void listen(adjusted.current, marks[0] + selected * bar)}>Escuchar ajuste en la marca</button>
          <button type="button" onClick={() => download(rendered.blob, basename(input.file.name) + "-" + bpm + "bpm.wav")}>Descargar WAV a tempo fijo</button>
        </div>
        <audio controls preload="metadata" ref={adjusted} src={adjustedUrl} aria-label="Escucha ajustada de CHOPPER" />
      </>}
    </Panel>
  </div>;
}
