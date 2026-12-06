"use client";

import { cloneElement, useEffect, useId, useRef, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import type { Fields } from "../lib/fields";
import { usePlayback } from "./playback-context";
import { durationOf, fileCheck } from "../lib/client-media";

export function useJob() {
  const [state, setState] = useState({ busy: false, error: "", message: "" });
  const active = useRef(false);
  async function run(message: string, task: () => Promise<void | string> | void | string, success = "Listo.") {
    if (active.current) return;
    active.current = true;
    setState({ busy: true, error: "", message });
    try {
      const result = await task();
      setState({ busy: false, error: "", message: result || success });
    } catch (error) {
      setState({ busy: false, error: error instanceof Error ? error.message : "La operación falló. Reintenta.", message: "" });
    } finally { active.current = false; }
  }
  return { ...state, run };
}

export function Status({ busy, error, message }: ReturnType<typeof useJob>) {
  return <div className="status" aria-live="polite">{busy && <progress />}{error ?
    <p role="alert" className="error">{error}</p> : message && <p>{message}</p>}</div>;
}

export function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label>{cloneElement(children, { id })}</div>;
}

export function CodeFields({ labels, values, update, readOnly }: {
  labels: Fields; values: Fields; update: (fields: Fields) => void; readOnly?: boolean;
}) {
  const [feedback, setFeedback] = useState("");
  const id = useId();
  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback(label + " copiado.");
    } catch { setFeedback("El navegador bloqueó el portapapeles. Puedes seleccionar y copiar el texto."); }
  }
  return <div>
    <div className="code-grid">{Object.entries(labels).map(([key, label]) =>
      <div className="code" key={key}>
        <div className="code-head"><label htmlFor={id + "-" + key}>{label}</label>
          <button type="button" className="quiet" aria-label={"Copiar " + label} onClick={() => copy(values[key] ?? "", label)}>Copiar</button></div>
        <textarea id={id + "-" + key} value={values[key] ?? ""} readOnly={readOnly}
          onChange={event => update({ ...values, [key]: event.target.value })} rows={key === "lyrics" || key === "lrc" || key === "prompt" || key === "description" ? 4 : 2} spellCheck={false} />
      </div>
    )}</div>
    <div className="actions">
      <button type="button" onClick={() => copy(Object.entries(labels).map(([key, label]) => label + "\n" + (values[key] ?? "")).join("\n\n"), "Conjunto")}>Copiar todo</button>
      <span role="status">{feedback}</span>
    </div>
  </div>;
}

function shortDuration(seconds: number) {
  const total = Math.round(seconds);
  return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
}

export function FilePicker({ label, kind, limit, durationLimit, file, onFile, disabled }: {
  label: string; kind: "audio" | "music" | "image" | "wav"; limit: number; durationLimit?: number;
  file?: File; disabled?: boolean; onFile: (file: File, duration?: number) => void;
}) {
  const playback = usePlayback();
  const [message, setMessage] = useState("");
  const [duration, setDuration] = useState<number>();
  const selected = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const accept = { audio: ".wav,.mp3", music: ".wav,.mp3,.flac,.m4a,.aac,.ogg,.opus", image: ".jpg,.jpeg,.png", wav: ".wav" }[kind];
  const formats = { audio: "WAV o MP3", music: "WAV, MP3, FLAC, M4A, AAC, Ogg u Opus", image: "PNG o JPG", wav: "WAV" }[kind];

  async function select(next?: File) {
    if (!next || input.current?.disabled) return;
    const current = ++selected.current;
    setMessage("Validando archivo…");
    try {
      const pattern = { audio: /\.(wav|mp3)$/i, music: /\.(wav|mp3|flac|m4a|aac|ogg|opus)$/i,
        image: /\.(png|jpe?g)$/i, wav: /\.wav$/i }[kind];
      fileCheck(next, pattern, limit);
      const seconds = kind === "image" ? undefined : await durationOf(next);
      if (seconds && durationLimit && seconds > durationLimit) throw new Error("Duración superior a " + shortDuration(durationLimit) + ".");
      if (selected.current !== current) return;
      setMessage("");
      if (input.current?.disabled) return;
      setDuration(seconds);
      onFile(next, seconds);
      if (kind !== "image") playback?.selectAudio(next);
    } catch (error) {
      if (selected.current === current) setMessage((error as Error).message);
    }
  }

  return <div className="picker">
    <label className="drop-zone" onDragOver={event => event.preventDefault()} onDrop={event => {
      event.preventDefault();
      void select(event.dataTransfer.files[0]);
    }}>
      <input ref={input} className="picker-input" type="file" aria-label={label} accept={accept} disabled={disabled}
        onChange={event => { const next = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void select(next); }} />
      <span className="drop-icon" aria-hidden="true">↑</span>
      <span><strong>{label}</strong><small>{formats} · hasta {limit} MiB{durationLimit ? " · " + shortDuration(durationLimit) : ""}</small></span>
    </label>
    {file && <p className="filename">{file.name}{duration ? " · " + shortDuration(duration) : ""}</p>}
    {message && <p role="status">{message}</p>}
  </div>;
}

export function useBlobUrl(blob?: Blob) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) { setUrl(""); return; }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="panel"><h2>{title}</h2>{children}</section>;
}
