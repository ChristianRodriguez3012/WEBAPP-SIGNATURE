"use client";

import { useState } from "react";
import { CodeFields } from "./common";

export function CoverPlaceholder({ label }: { label: string }) {
  return <div className="cover-empty">
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3.5" y="3.5" width="17" height="17" rx="2" />
      <circle cx="9" cy="9" r="1.5" />
      <path d="m4 17 4.5-4.5 3 3 4-4 4.5 4.5" />
    </svg>
    <span>{label}</span>
  </div>;
}

export function GeminiSetup() {
  return <details className="setup-note">
    <summary>Configurar Gemini</summary>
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
