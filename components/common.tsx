"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Fields } from "../lib/fields";
import { durationOf, fileCheck } from "../lib/client-media";

export function useJob() {
  const [state, setState] = useState({ busy: false, error: "", message: "" });
  const active = useRef(false);
  async function run(message: string, task: () => Promise<void> | void, success = "Listo.") {
    if (active.current) return;
    active.current = true;
    setState({ busy: true, error: "", message });
    try {
      await task();
      setState({ busy: false, error: "", message: success });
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

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

export function CodeFields({ labels, values, update }: {
  labels: Fields; values: Fields; update: (fields: Fields) => void;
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
        <textarea id={id + "-" + key} value={values[key] ?? ""}
          onChange={event => update({ ...values, [key]: event.target.value })} rows={key === "lyrics" || key === "lrc" || key === "prompt" || key === "description" ? 4 : 2} spellCheck={false} />
      </div>
    )}</div>
    <div className="actions">
      <button type="button" onClick={() => copy(Object.entries(labels).map(([key, label]) => label + "\n" + (values[key] ?? "")).join("\n\n"), "Conjunto")}>Copiar todo</button>
      <span role="status">{feedback}</span>
    </div>
  </div>;
}

export function FilePicker({ label, kind, limit, durationLimit, file, onFile }: {
  label: string; kind: "audio" | "image" | "wav"; limit: number; durationLimit?: number;
  file?: File; onFile: (file: File, duration?: number) => void;
}) {
  const [message, setMessage] = useState("");
  const [duration, setDuration] = useState<number>();
  const selected = useRef(0);
  const accept = { audio: ".wav,.mp3", image: ".jpg,.jpeg,.png", wav: ".wav" }[kind];
  return <div className="picker">
    <Field label={label}>
      <input type="file" accept={accept} onChange={async event => {
        const next = event.target.files?.[0];
        event.target.value = "";
        if (!next) return;
        const current = ++selected.current;
        setMessage("Validando archivo…");
        try {
          const pattern = kind === "image" ? /\.(png|jpe?g)$/i : kind === "wav" ? /\.wav$/i : /\.(wav|mp3)$/i;
          fileCheck(next, pattern, limit);
          const seconds = kind === "image" ? undefined : await durationOf(next);
          if (seconds && durationLimit && seconds > durationLimit) throw new Error("Duración superior a " + durationLimit + " segundos.");
          if (selected.current !== current) return;
          setDuration(seconds);
          onFile(next, seconds);
          setMessage("");
        } catch (error) {
          if (selected.current === current) setMessage((error as Error).message);
        }
      }} />
    </Field>
    <small>{accept.replaceAll(".", "").toUpperCase()} · hasta {limit} MiB{durationLimit ? " · " + durationLimit + " s" : ""}</small>
    {file && <p className="filename">{file.name}{duration ? " · " + duration.toFixed(1) + " s" : ""}</p>}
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
