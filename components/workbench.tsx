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
    mark: "M3 7h11 M8.5 7v7l-2 3.5 4-1.5-2 4v4 M18 24V7l10 17V7",
  },
  {
    id: "dropkit", name: "DROPKIT", label: "Video para YouTube", initials: "DK", color: "#ffad72",
    mark: "M3.5 7.5h4a7.5 7.5 0 0 1 0 15h-4z M7.5 12l4.5 3-4.5 3z M19.5 7.5v15m0-7 9-8m-9 8 9 7",
  },
  {
    id: "sleeve", name: "SLEEVE", label: "Arte de portada", initials: "SL", color: "#f69ac7",
    mark: "M14.5 8H8.3C2.9 8 2.9 15 8.3 15h1.9c5.4 0 5.4 7 0 7H4 M20 7v16h10 M27 7h3v3",
  },
  {
    id: "stamp", name: "STAMP", label: "Etiquetas de audio", initials: "ST", color: "#f5d46f",
    mark: "M14 8H8c-5.5 0-5.5 7 0 7h1.5c5.5 0 5.5 7 0 7H4 M18 8h12 M24 8v16 M24 18h4l3 3-3 3h-4",
  },
  {
    id: "index", name: "INDEX", label: "Catálogo y canal", initials: "IX", color: "#74d5ee",
    mark: "M4 8h8 M8 8v14 M4 22h8 M17 8l11 14 M28 8 17 22 M4 26h10 M18 26h11",
  },
  {
    id: "dealpack", name: "DEALPACK", label: "Paquetes de licencia", initials: "DP", color: "#80dfb9",
    mark: "M3.5 7.5h4a7.5 7.5 0 0 1 0 15h-4z M20 24V7h7l4 4.5-4 4.5h-7 M20 7l4.5 3v6",
  },
  {
    id: "level", name: "LEVEL", label: "Sonoridad y picos", initials: "LV", color: "#a4b7ff",
    mark: "M4 7v17h9 M17 7l5.5 15L28 7 M17.5 24v2 M27.5 21v5 M31 17v9",
  },
] as const;

function ModuleMark({ module }: { module: (typeof modules)[number] }) {
  return <svg viewBox="0 0 34 30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
    <title>{module.initials}</title>
    <path d={module.mark} />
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
