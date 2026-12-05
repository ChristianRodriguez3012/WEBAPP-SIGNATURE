"use client";

import { useState } from "react";
import { emptyFields, metadataLabels, type Fields } from "../lib/fields";
import type { defaults } from "../lib/limits";
import { Dropkit, Sleeve, Takenote } from "./creation";
import { Level, Stamp } from "./audio-tools";
import { Dealpack, IndexTool } from "./library";

const modules = [
  { id: "takenote", name: "TAKENOTE", label: "Letras y transcripción", glyph: "≋", description: "Edita la letra, ajusta los tiempos y exporta TXT o LRC.", color: "#c8fc79" },
  { id: "dropkit", name: "DROPKIT", label: "Video y metadatos", glyph: "▷", description: "Prepara el video de imagen fija y los metadatos de tu próximo lanzamiento.", color: "#fccb84" },
  { id: "sleeve", name: "SLEEVE", label: "Arte de portada", glyph: "◈", description: "Define una dirección visual y conviértela en una portada original.", color: "#e6a8f9" },
  { id: "stamp", name: "STAMP", label: "Etiquetas de audio", glyph: "▱", description: "Añade etiquetas y portada a una copia de tu audio.", color: "#fa9a90" },
  { id: "index", name: "INDEX", label: "Catálogo local", glyph: "☷", description: "Organiza beats, borradores y publicaciones en tu navegador.", color: "#86ddec" },
  { id: "dealpack", name: "DEALPACK", label: "Paquetes de licencia", glyph: "⊞", description: "Reúne tus términos, créditos y archivos en un paquete descargable.", color: "#fce189" },
  { id: "level", name: "LEVEL", label: "Sonoridad y versiones", glyph: "▥", description: "Mide sonoridad y picos, y genera una copia con ganancia controlada.", color: "#a5abfc" },
] as const;

const bars = Array.from({ length: 74 }, (_, index) => {
  const envelope = 0.3 + Math.sin(index * 0.14) ** 2 * 0.7;
  return Math.round((0.24 + Math.sin(index * 1.85) ** 2 * 0.76) * envelope * 90);
});

export default function Workbench({ limits, localMedia }: { limits: typeof defaults; localMedia: boolean }) {
  const [selected, setSelected] = useState<(typeof modules)[number]["id"]>("takenote");
  const [shared, setShared] = useState<Fields>(() => emptyFields(metadataLabels));
  const current = modules.find(item => item.id === selected)!;
  const content = {
    takenote: <Takenote limits={limits} />,
    dropkit: <Dropkit limits={limits} share={setShared} />,
    sleeve: <Sleeve imported={shared} />,
    stamp: <Stamp limits={limits} imported={shared} />,
    index: <IndexTool imported={shared} />,
    dealpack: <Dealpack limits={limits} imported={shared} />,
    level: <Level limits={limits} />,
  };

  return <div className="shell" style={{ "--accent": current.color } as React.CSSProperties}>
    <aside className="sidebar">
      <header className="brand">
        <div className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></div>
        <div><strong>SIGNATURE</strong><small>Music workflow tools</small></div>
      </header>
      <nav aria-label="Módulos">
        {modules.map(module => <button key={module.id} aria-current={selected === module.id ? "page" : undefined}
          className={selected === module.id ? "module active" : "module"} onClick={() => setSelected(module.id)}>
          <span className="glyph" aria-hidden="true">{module.glyph}</span>
          <span><strong>{module.name}</strong><small>{module.label}</small></span>
        </button>)}
      </nav>
      <footer className="sidebar-foot"><i aria-hidden="true" /> {localMedia ? "Procesamiento local habilitado" : "Espacio de trabajo"}</footer>
    </aside>
    <main className="workspace">
      <div className="hero">
        <div><div className="eyebrow">{current.label}</div><h1>{current.name}</h1><p>{current.description}</p></div>
        <div className="signal" aria-hidden="true">{bars.map((height, index) =>
          <i key={index} style={{ height: height + "%", opacity: 0.27 + height / 135 }} />)}</div>
      </div>
      {modules.map(module => <div key={module.id} hidden={selected !== module.id}>{content[module.id]}</div>)}
    </main>
  </div>;
}
