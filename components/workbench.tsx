"use client";

import { useCallback, useId, useMemo, useRef, useState, type CSSProperties, type SyntheticEvent } from "react";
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
    inset: { x: 18, y: 12 },
    symbol: "M4 12h.5A1.5 1.5 0 0 1 6 13.5v5A1.5 1.5 0 0 1 4.5 20H4A1.5 1.5 0 0 1 2.5 18.5v-5A1.5 1.5 0 0 1 4 12Z M9 7h.5a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 9.5 25H9a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 9 7Z M15 2h6a3 3 0 0 1 3 3v22a3 3 0 0 1-3 3h-6a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3Z M26.5 7h.5a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 27 25h-.5a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 26.5 7Z M31.5 12h.5a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 32 20h-.5a1.5 1.5 0 0 1-1.5-1.5v-5a1.5 1.5 0 0 1 1.5-1.5Z",
  },
  {
    id: "dropkit", name: "DROPKIT", label: "Video para YouTube", initials: "DK", color: "#ffad72",
    inset: { x: 25.75, y: 20 },
    symbol: "M7 4h22a5 5 0 0 1 5 5v14a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5Z M12.5 8.7v14.6L26 16Z",
  },
  {
    id: "sleeve", name: "SLEEVE", label: "Arte de portada", initials: "S", color: "#f69ac7",
    inset: { x: 26, y: 6.5 },
    symbol: "M7 2.5h22a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4v-20a4 4 0 0 1 4-4Z M6 26h24L22 15l-6 7-4-4-6 8Z M15.5 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  },
  {
    id: "stamp", name: "STAMP", label: "Etiquetas de audio", initials: "S", color: "#f5d46f",
    inset: { x: 20, y: 16.5 },
    symbol: "M5 4h11.8a4 4 0 0 1 2.8 1.2l12.5 12.5a3 3 0 0 1 0 4.2l-8.8 8.8a3 3 0 0 1-4.2 0L6.2 17.8A4 4 0 0 1 5 15V4Z M14 11a2.7 2.7 0 1 1-5.4 0 2.7 2.7 0 0 1 5.4 0Z",
  },
  {
    id: "index", name: "INDEX", label: "Catálogo y canal", initials: "I", color: "#74d5ee",
    inset: { x: 26.5, y: 22.5 },
    symbol: "M6 3h24a3 3 0 0 1 3 3v22a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z M8 8h3v3H8Z M15 8h13v3H15Z M8 15h3v3H8Z M15 15h13v3H15Z M8 22h3v3H8Z M15 22h6v3h-6Z",
  },
  {
    id: "dealpack", name: "DEALPACK", label: "Paquetes de licencia", initials: "DP", color: "#80dfb9",
    inset: { x: 10.25, y: 19.75 },
    symbol: "M3 9.5 17.5 2l14.8 7.5L18 17Z M3 12.5l13.5 7v13.3L4.8 26.5A3.5 3.5 0 0 1 3 23.4Z M19.5 19.5 33 12.5v10.9a3.5 3.5 0 0 1-1.8 3.1l-11.7 6.3Z",
  },
  {
    id: "level", name: "LEVEL", label: "Sonoridad y picos", initials: "L", color: "#a4b7ff",
    inset: { x: 21.75, y: 13 },
    symbol: "M3 21a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 8 21v8.5A1.5 1.5 0 0 1 6.5 31h-2A1.5 1.5 0 0 1 3 29.5Z M11 14a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 16 14v15.5a1.5 1.5 0 0 1-1.5 1.5h-2a1.5 1.5 0 0 1-1.5-1.5Z M18.5 4A1.5 1.5 0 0 1 20 2.5h3.5A1.5 1.5 0 0 1 25 4v25.5a1.5 1.5 0 0 1-1.5 1.5H20a1.5 1.5 0 0 1-1.5-1.5Z M27 9a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 32 9v20.5a1.5 1.5 0 0 1-1.5 1.5h-2a1.5 1.5 0 0 1-1.5-1.5Z",
  },
] as const;

// The initials are small, fixed strokes so they keep their shape in every font.
const initialStrokes = {
  D: "M0 0h1.2Q4 0 4 3T1.2 6H0Z",
  I: "M.5 0h3 M2 0v6 M.5 6h3",
  K: "M0 0v6 M4 0 0 3l4 3",
  L: "M0 0v6h4",
  N: "M0 6V0l4 6V0",
  P: "M0 6V0h2.25a1.75 1.75 0 1 1 0 3.5H0",
  S: "M4 0H1.5a1.5 1.5 0 1 0 0 3h1a1.5 1.5 0 1 1 0 3H0",
  T: "M0 0h4 M2 0v6",
} as const;

function ModuleMark({ module }: { module: (typeof modules)[number] }) {
  const mask = useId();
  const advance = 5.5;
  const width = 4 + advance * (module.initials.length - 1);

  return <svg viewBox="0 0 36 36" aria-hidden="true">
    <title>{module.initials}</title>
    <defs>
      <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="36" height="36">
        <rect width="36" height="36" fill="white" />
        <g fill="none" stroke="black" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
          {Array.from(module.initials, (initial, index) => (
            <path key={index} d={initialStrokes[initial as keyof typeof initialStrokes]}
              transform={`translate(${module.inset.x - width / 2 + index * advance} ${module.inset.y})`} />
          ))}
        </g>
      </mask>
    </defs>
    <path d={module.symbol} fill="currentColor" fillRule="evenodd" mask={`url(#${mask})`} />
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
