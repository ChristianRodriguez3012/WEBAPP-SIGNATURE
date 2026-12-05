"use client";

import { useCallback, useMemo, useRef, useState, type CSSProperties, type SyntheticEvent } from "react";
import { emptyFields, metadataLabels, type Fields } from "../lib/fields";
import type { defaults } from "../lib/limits";
import { Dropkit, Sleeve } from "./creation";
import { AudioDock } from "./audio-dock";
import { PlaybackContext } from "./playback-context";
import { Takenote } from "./takenote";
import { Level, Stamp } from "./audio-tools";
import { Dealpack, IndexTool } from "./library";

const modules = [
  { id: "takenote", name: "TAKENOTE", label: "Letras sincronizadas", color: "#b7a2ff", path: "M3 12h3l2-7 4 14 3-9 2 2h4" },
  { id: "dropkit", name: "DROPKIT", label: "Video para YouTube", color: "#ffad72", path: "M4 6h16v12H4z M10 9l5 3-5 3z" },
  { id: "sleeve", name: "SLEEVE", label: "Arte de portada", color: "#f69ac7", path: "M4 4h16v16H4z M4 16l5-5 4 4 2-2 5 5 M15 8h1" },
  { id: "stamp", name: "STAMP", label: "Etiquetas de audio", color: "#f5d46f", path: "M4 6h8l8 8-6 6-8-8z M8 9h.01" },
  { id: "index", name: "INDEX", label: "Catálogo y canal", color: "#74d5ee", path: "M4 6h16 M4 12h16 M4 18h16 M8 4v16" },
  { id: "dealpack", name: "DEALPACK", label: "Paquetes de licencia", color: "#80dfb9", path: "M4 7l8-4 8 4v10l-8 4-8-4z M4 7l8 4 8-4 M12 11v10" },
  { id: "level", name: "LEVEL", label: "Sonoridad y picos", color: "#a4b7ff", path: "M4 20v-5 M9 20V9 M14 20V4 M19 20V7" },
] as const;

function ModuleIcon({ path }: { path: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d={path} />
  </svg>;
}

export default function Workbench({ limits, localMedia, geminiReady, youtubeReady, openIndex }: {
  limits: typeof defaults; localMedia: boolean; geminiReady: boolean; youtubeReady: boolean; openIndex: boolean;
}) {
  const [selected, setSelected] = useState<(typeof modules)[number]["id"]>(openIndex ? "index" : "takenote");
  const [shared, setShared] = useState<Fields>(() => emptyFields(metadataLabels));
  const [art, setArt] = useState<File>();
  const [sleeveBrief, setSleeveBrief] = useState<Fields>();
  const [track, setTrack] = useState<File>();
  const monitor = useRef<HTMLAudioElement>(null);
  const playing = useRef<HTMLMediaElement | null>(null);
  const selectAudio = useCallback((file: File) => {
    monitor.current?.pause();
    setTrack(file);
  }, []);
  const pauseMonitor = useCallback(() => { monitor.current?.pause(); }, []);
  const playback = useMemo(() => ({ selectAudio, pauseMonitor }), [selectAudio, pauseMonitor]);

  function navigate(next: typeof selected) {
    if (next === selected) return;
    if (next === "takenote") pauseMonitor();
    if (playing.current !== monitor.current) playing.current?.pause();
    setSelected(next);
  }

  function claimPlayback(event: SyntheticEvent<HTMLDivElement>) {
    const media = event.target;
    if (!(media instanceof HTMLMediaElement) || media.paused) return;
    if (media.closest("[hidden]")) { media.pause(); return; }
    if (playing.current !== media) playing.current?.pause();
    playing.current = media;
  }

  const current = modules.find(item => item.id === selected)!;
  const content = {
    takenote: <Takenote limits={limits} geminiReady={geminiReady} />,
    dropkit: <Dropkit limits={limits} share={setShared} coverFromSleeve={art} geminiReady={geminiReady}
      openSleeve={fields => { setShared(fields); setSleeveBrief({ ...fields }); navigate("sleeve"); }} />,
    sleeve: <Sleeve imported={shared} incoming={sleeveBrief} geminiReady={geminiReady} shareCover={setArt} />,
    stamp: <Stamp limits={limits} imported={shared} coverFromSleeve={art} />,
    index: <IndexTool imported={shared} youtubeReady={youtubeReady} />,
    dealpack: <Dealpack limits={limits} imported={shared} localMedia={localMedia} geminiReady={geminiReady} />,
    level: <Level limits={limits} />,
  };

  return <PlaybackContext.Provider value={playback}>
    <div className="shell with-audio-dock" style={{ "--accent": current.color } as CSSProperties} onPlayCapture={claimPlayback}>
    <aside className="sidebar">
      <header className="brand">
        <div className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></div>
        <div><strong>SIGNATURE</strong><small>Music workflow tools</small></div>
      </header>
      <nav aria-label="Módulos">
        {modules.map(module => <button key={module.id} aria-current={selected === module.id ? "page" : undefined}
          style={{ "--module-color": module.color } as CSSProperties}
          className={selected === module.id ? "module active" : "module"} onClick={() => navigate(module.id)}>
          <span className="glyph"><ModuleIcon path={module.path} /></span>
          <span><strong>{module.name}</strong><small>{module.label}</small></span>
        </button>)}
      </nav>
      <footer className="sidebar-foot"><i aria-hidden="true" /> {localMedia ? "Procesamiento local" : "Vista en navegador"}</footer>
    </aside>
    <main className="workspace">
      <header className="hero" key={selected}>
        <div className="hero-symbol"><ModuleIcon path={current.path} /></div>
        <div><div className="eyebrow">{current.label}</div><h1>{current.name}</h1></div>
        <span className="head-divider" />
      </header>
      {modules.map(module => <div className="module-work" key={module.id} hidden={selected !== module.id}>{content[module.id]}</div>)}
    </main>
    <AudioDock track={track} player={monitor} audioLimit={limits.audio} selectAudio={selectAudio} />
    </div>
  </PlaybackContext.Provider>;
}
