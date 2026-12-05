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
  {
    id: "takenote", name: "TAKENOTE", label: "Letras sincronizadas", initials: "TN", color: "#b7a2ff",
    symbol: "M4.5 12a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-3 0v-5a1.5 1.5 0 0 1 1.5-1.5Z M9 8a1.5 1.5 0 0 1 1.5 1.5v13a1.5 1.5 0 0 1-3 0v-13A1.5 1.5 0 0 1 9 8Z M13.5 4A1.5 1.5 0 0 1 15 5.5v21a1.5 1.5 0 0 1-3 0v-21A1.5 1.5 0 0 1 13.5 4Z M18 1.5A1.5 1.5 0 0 1 19.5 3v26a1.5 1.5 0 0 1-3 0V3A1.5 1.5 0 0 1 18 1.5Z M22.5 5A1.5 1.5 0 0 1 24 6.5v19a1.5 1.5 0 0 1-3 0v-19A1.5 1.5 0 0 1 22.5 5Z M27 8a1.5 1.5 0 0 1 1.5 1.5v13a1.5 1.5 0 0 1-3 0v-13A1.5 1.5 0 0 1 27 8Z M31.5 12a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-3 0v-5a1.5 1.5 0 0 1 1.5-1.5Z",
  },
  {
    id: "dropkit", name: "DROPKIT", label: "Video para YouTube", initials: "DK", color: "#ffad72",
    symbol: "M7 4h22a5 5 0 0 1 5 5v14a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5Z M12.5 8.7v14.6L26 16Z",
  },
  {
    id: "sleeve", name: "SLEEVE", label: "Arte de portada", initials: "S", color: "#f69ac7",
    symbol: "M7 2.5h22a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4v-20a4 4 0 0 1 4-4Z M6 26h24L22 15l-6 7-4-4-6 8Z M15.5 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  },
  {
    id: "stamp", name: "STAMP", label: "Etiquetas de audio", initials: "S", color: "#f5d46f",
    symbol: "M5 4h11.8a4 4 0 0 1 2.8 1.2l12.5 12.5a3 3 0 0 1 0 4.2l-8.8 8.8a3 3 0 0 1-4.2 0L6.2 17.8A4 4 0 0 1 5 15V4Z M14 11a2.7 2.7 0 1 1-5.4 0 2.7 2.7 0 0 1 5.4 0Z",
  },
  {
    id: "index", name: "INDEX", label: "Catálogo y canal", initials: "I", color: "#74d5ee",
    symbol: "M6 3h24a3 3 0 0 1 3 3v22a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z M8 8h3v3H8Z M15 8h13v3H15Z M8 15h3v3H8Z M15 15h13v3H15Z M8 22h3v3H8Z M15 22h13v3H15Z",
  },
  {
    id: "dealpack", name: "DEALPACK", label: "Paquetes de licencia", initials: "DP", color: "#80dfb9",
    symbol: "M3 9.5 17.5 2l14.8 7.5L18 17Z M3 12.5l13.5 7v13.3L4.8 26.5A3.5 3.5 0 0 1 3 23.4Z M19.5 19.5 33 12.5v10.9a3.5 3.5 0 0 1-1.8 3.1l-11.7 6.3Z",
  },
  {
    id: "level", name: "LEVEL", label: "Sonoridad y picos", initials: "L", color: "#a4b7ff",
    symbol: "M3 21a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 8 21v8.5A1.5 1.5 0 0 1 6.5 31h-2A1.5 1.5 0 0 1 3 29.5Z M11 14a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 16 14v15.5a1.5 1.5 0 0 1-1.5 1.5h-2a1.5 1.5 0 0 1-1.5-1.5Z M19 4a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 24 4v25.5a1.5 1.5 0 0 1-1.5 1.5h-2a1.5 1.5 0 0 1-1.5-1.5Z M27 9a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 32 9v20.5a1.5 1.5 0 0 1-1.5 1.5h-2a1.5 1.5 0 0 1-1.5-1.5Z",
  },
] as const;

function ModuleMark({ module }: { module: (typeof modules)[number] }) {
  const badgeWidth = module.initials.length === 2 ? 15 : 10;
  const badgeLeft = 35 - badgeWidth;

  return <svg viewBox="0 0 36 36" aria-hidden="true">
    <path d={module.symbol} fill="currentColor" fillRule="evenodd" />
    <rect x={badgeLeft} y="24.5" width={badgeWidth} height="10.5" rx="2.4"
      fill="var(--mark-surface, #1c1c1e)" stroke="currentColor" strokeWidth=".8" />
    <text x={badgeLeft + badgeWidth / 2} y="32.2" textAnchor="middle" fill="currentColor" fontSize="7.4" fontWeight="750">
      {module.initials}
    </text>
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
          <span className="glyph"><ModuleMark module={module} /></span>
          <span><strong>{module.name}</strong><small>{module.label}</small></span>
        </button>)}
      </nav>
      <footer className="sidebar-foot"><i aria-hidden="true" /> {localMedia ? "Procesamiento local" : "Vista en navegador"}</footer>
    </aside>
    <main className="workspace">
      <header className="hero" key={selected}>
        <div className="hero-mark"><ModuleMark module={current} /></div>
        <div>
          <h1>{current.name}</h1>
          <p>{current.label}</p>
        </div>
      </header>
      {modules.map(module => <div className="module-work" key={module.id} hidden={selected !== module.id}>{content[module.id]}</div>)}
    </main>
    <AudioDock track={track} player={monitor} audioLimit={limits.audio} selectAudio={selectAudio} />
    </div>
  </PlaybackContext.Provider>;
}
