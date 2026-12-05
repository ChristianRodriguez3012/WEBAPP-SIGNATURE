"use client";

import { useState } from "react";
import { CodeFields } from "./common";

export function AiMark() {
  return <svg aria-hidden="true" className="ai-mark" viewBox="0 0 20 20" fill="none"><path d="M10 1.7c.8 4.6 3.7 7.5 8.3 8.3-4.6.8-7.5 3.7-8.3 8.3C9.2 13.7 6.3 10.8 1.7 10 6.3 9.2 9.2 6.3 10 1.7Z" fill="currentColor" /></svg>;
}

export function GeminiSetup() {
  return <details className="setup-note">
    <summary><AiMark /> Configurar Gemini</summary>
    <p>Copia <code>.env.example</code> a <code>.env.local</code> y guarda la clave en <code>GEMINI_API_KEY</code>. Reinicia SIGNATURE para activarla.</p>
    <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Obtener clave en Google AI Studio ↗</a>
  </details>;
}

export function Chips({ options, value, onSelect }: { options: string[]; value: string; onSelect: (value: string) => void }) {
  return <div className="chips">{options.map(option => <button type="button" key={option} aria-pressed={value === option}
    onClick={() => onSelect(option)}>{option}</button>)}</div>;
}

export function Review({ proposed, current, labels, apply }: { proposed: Record<string, string>; current: Record<string, string>;
  labels: Record<string, string>; apply: (fields: Record<string, string>) => void }) {
  const [accepted, setAccepted] = useState<Record<string, boolean>>({});
  const [edited, setEdited] = useState(proposed);
  const fields = Object.keys(labels).filter(key => proposed[key] && proposed[key] !== current[key]);
  if (!fields.length) return <p role="status">Gemini no sugirió cambios de escritura.</p>;
  return <div className="review">
    <strong>Correcciones sugeridas</strong>
    {fields.map(key => <label key={key} className="check">
      <input type="checkbox" checked={accepted[key] ?? true} onChange={event => setAccepted({ ...accepted, [key]: event.target.checked })} />
      <span>Aplicar {labels[key].toLowerCase()}{current[key] && <> · <del>{current[key]}</del></>}</span>
    </label>)}
    <CodeFields labels={Object.fromEntries(fields.map(key => [key, labels[key]]))} values={edited} update={setEdited} />
    <button onClick={() => apply(Object.fromEntries(fields.filter(key => accepted[key] ?? true).map(key => [key, edited[key]])))}>Aplicar selección</button>
  </div>;
}
