"use client";

import { useCallback, useMemo, useRef, useState, type CSSProperties, type SyntheticEvent } from "react";
import { emptyFields, metadataLabels, type Fields } from "../lib/fields";
import type { defaults } from "../lib/limits";
import { Dropkit, Sleeve } from "./creation";
import { AudioDock } from "./audio-dock";
import { PlaybackContext } from "./playback-context";
import { Takenote } from "./takenote";
import { Keyscan, type MusicTransfer } from "./keyscan";
import { GeminiProfile, GeminiProfileContext } from "./gemini-profile";
import { Harmony } from "./harmony";
import { Chopper } from "./chopper";
import type { BeatGridInput } from "../lib/beat-grid";
import { Level, Stamp } from "./audio-tools";
import { Dealpack, IndexTool } from "./library";

const modules = [
  {
    id: "takenote", name: "TAKENOTE", label: "Letras sincronizadas", initials: "TN", color: "#b49aff",
    // The upper step and the rising pulse share the T and N strokes.
    symbol: "M2.5 19h3.2l2-5.2 4.3 10.6V8 M7 8h10v16 M17 8l8.5 16V11l4 8h4",
  },
  {
    id: "dropkit", name: "DROPKIT", label: "Video para YouTube", initials: "DK", color: "#ffac69",
    // The camera body and the lens hinge suggest a D and K in profile.
    symbol: "M3.5 8.5h10a9.8 9.8 0 0 1 0 19.6h-10Z M23.3 12v13 M23.3 18.3l9.2-6.5v13Z",
    detail: "M9.5 13.5v9.5l8-4.75Z",
  },
  {
    id: "sleeve", name: "SLEEVE", label: "Arte de portada", initials: "S", color: "#f990c9",
    // The S is the continuous river line crossing the illustrated frame.
    symbol: "M7 4h22a3 3 0 0 1 3 3v22a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z M4 21l7-8 4.7 5.2 M32 14c-7.5-1.5-13.8.6-13.8 4.2 0 4 6 3.1 6 6.2 0 2.7-7.2 4.2-20.2 3.6",
    detail: "M27 9a1.65 1.65 0 1 1-3.3 0 1.65 1.65 0 0 1 3.3 0Z",
  },
  {
    id: "stamp", name: "STAMP", label: "Etiquetas de audio", initials: "S", color: "#f7d567",
    // The cord from the punched hole makes the S and meets the edge of the tag.
    symbol: "M5 5h10.2a3.4 3.4 0 0 1 2.4 1l13 13a2.4 2.4 0 0 1 0 3.4l-8.2 8.2a2.4 2.4 0 0 1-3.4 0l-13-13a3.4 3.4 0 0 1-1-2.4Z M13.5 10.7c4.1-.9 7.2.8 7.2 3.6 0 2.5-4.9 3.4-4.9 6.4s4.3 4.6 10.4 5.8",
    detail: "M14.5 10.5a2.15 2.15 0 1 1-4.3 0 2.15 2.15 0 0 1 4.3 0Z",
  },
  {
    id: "keyscan", name: "KEYSCAN", label: "Tonalidad y BPM", initials: "KS", color: "#ff9eaa",
    // The branches of the key form the K; the winding scanner trace suggests the S.
    symbol: "M11.3 9.5a5.8 5.8 0 1 1-8 8.4 5.8 5.8 0 0 1 8-8.4Z M12.7 17.5l7-6.8c3.9-3.8 10.1-5.1 12-1.3 1.5 3-3 5.8-7.1 7.8s-7.5 5.3-5.6 8c2 2.8 7.3 1.6 12-2.2 M12.7 17.5l6.5 7.7",
  },
  {
    id: "chopper", name: "CHOPPER", label: "Audio a tempo fijo", initials: "C", color: "#95e4d0",
    symbol: "M15 7C8 5 4 10 4 18s4 13 11 11 M21 5v26 M28 8v6m0 8v6 M10 18h8m6 0h8",
  },
  {
    id: "harmony", name: "HARMONY", label: "Bajo a MIDI", initials: "H", color: "#c9b6ef",
    symbol: "M7 8v20m22-20v20M7 20h22 M12 18v-6m6 6V9m6 9v-6",
  },
  {
    id: "index", name: "INDEX", label: "Catálogo y canal", initials: "I", color: "#74dcf4",
    // The I is the table's vertical divider capped by its top and bottom rules.
    symbol: "M7 4.5h22a3 3 0 0 1 3 3v21a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-21a3 3 0 0 1 3-3Z M8.5 9.5h19 M18 9.5v17 M8.5 26.5h19 M9 15h4.5 M9 20.8h4.5 M22.5 15H27 M22.5 20.8H27",
  },
  {
    id: "dealpack", name: "DEALPACK", label: "Paquetes de licencia", initials: "DP", color: "#7ee5ba",
    // The bowed seam and the lid fold meet at the box's central spine.
    symbol: "M3.5 10.5 18 3l14.5 7.5v13.7L18 32 3.5 24.2Z M3.5 10.5C13 11 18 13.8 18 18s-5 7.2-14.5 6.2 M18 32V18l9.8-5c2.8-1.5 2.8-4.1 0-5.1",
  },
  {
    id: "level", name: "LEVEL", label: "Sonoridad y picos", initials: "L", color: "#9eb8ff",
    // The chart axes form the L and support the meter bars.
    symbol: "M5.5 5v24.5h25 M13 24.5v-8.5 M18.8 24.5V10 M24.5 24.5V5.5 M30.3 24.5V12",
  },
] as const;

function ModuleMark({ module }: { module: (typeof modules)[number] }) {
  return <svg viewBox="0 0 36 36" aria-hidden="true">
    <title>{module.initials}</title>
    <path d={module.symbol} fill="none" stroke="currentColor" strokeWidth="2.35" strokeLinecap="round" strokeLinejoin="round" />
    {"detail" in module && <path d={module.detail} fill="currentColor" />}
  </svg>;
}

export default function Workbench({ limits, localMedia, geminiReady: localGeminiReady, youtubeReady, openIndex }: {
  limits: typeof defaults; localMedia: boolean; geminiReady: boolean; youtubeReady: boolean; openIndex: boolean;
}) {
  const [selected, setSelected] = useState<(typeof modules)[number]["id"]>(openIndex ? "index" : "takenote");
  const [shared, setShared] = useState<Fields>(() => emptyFields(metadataLabels));
  const [art, setArt] = useState<File>();
  const [sleeveBrief, setSleeveBrief] = useState<Fields>();
  const [track, setTrack] = useState<File>();
  const [musicTransfer, setMusicTransfer] = useState<MusicTransfer>();
  const [chopper, setChopper] = useState<{ session: number; input: BeatGridInput }>();
  const [personalGemini, setPersonalGemini] = useState(false);
  const geminiReady = personalGemini || localGeminiReady;
  const profile = useRef<HTMLDialogElement>(null);
  const openProfile = useCallback(() => profile.current?.showModal(), []);
  const [harmony, setHarmony] = useState<{ session: number; input: BeatGridInput }>();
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
    takenote: <Takenote limits={limits} localMedia={localMedia} />,
    dropkit: <Dropkit limits={limits} incomingMusic={musicTransfer} clearMusic={() => setMusicTransfer(undefined)} share={setShared} coverFromSleeve={art} geminiReady={geminiReady}
      openSleeve={fields => { setShared(fields); setSleeveBrief({ ...fields }); navigate("sleeve"); }} />,
    sleeve: <Sleeve imported={shared} incoming={sleeveBrief} geminiReady={geminiReady} shareCover={setArt} />,
    stamp: <Stamp limits={limits} imported={shared} coverFromSleeve={art} />,
    keyscan: <Keyscan limits={limits} localMedia={localMedia}
      send={analysis => { setMusicTransfer(analysis); navigate("dropkit"); }}
      openChopper={input => { setChopper(previous => ({ session: (previous?.session ?? 0) + 1, input })); navigate("chopper"); }}
      openHarmony={input => { setHarmony(previous => ({ session: (previous?.session ?? 0) + 1, input })); navigate("harmony"); }} />,
    chopper: <Chopper key={chopper?.session} input={chopper?.input} openKeyscan={() => navigate("keyscan")} />,
    harmony: <Harmony key={harmony?.session} input={harmony?.input} openKeyscan={() => navigate("keyscan")} />,
    index: <IndexTool imported={shared} youtubeReady={youtubeReady} />,
    dealpack: <Dealpack limits={limits} imported={shared} localMedia={localMedia} geminiReady={geminiReady} />,
    level: <Level limits={limits} />,
  };

  return <PlaybackContext.Provider value={playback}>
    <GeminiProfileContext.Provider value={openProfile}>
    <div className="shell with-audio-dock" data-takenote={selected === "takenote" || undefined} style={{ "--accent": current.color } as CSSProperties} onPlayCapture={claimPlayback}>
    <aside className="sidebar">
      <header className="brand">
        <div className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></div>
        <div><strong>SIGNATURE</strong><small>Music workflow tools</small></div>
      </header>
      <nav aria-label="Módulos">
        {modules.map(module => <button key={module.id} title={module.name} aria-label={selected === "takenote" ? module.name : undefined} aria-current={selected === module.id ? "page" : undefined}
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
          <p>{selected === "takenote" ? "by SIGNATURE" : current.label}</p>
        </div>
        <button type="button" className="gemini-profile-button" onClick={openProfile} aria-label="Perfil de Gemini"
          title="Perfil de Gemini" data-ready={geminiReady}>
          <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <circle cx="12" cy="7.5" r="3.2" /><path d="M4.7 20a7.3 7.3 0 0 1 14.6 0" strokeLinecap="round" />
          </svg>
        </button>
      </header>
      {modules.map(module => <div className="module-work" key={module.id} hidden={selected !== module.id}>{content[module.id]}</div>)}
    </main>
    <GeminiProfile dialog={profile} personal={personalGemini} local={localGeminiReady} update={setPersonalGemini} />
    <AudioDock track={track} player={monitor} audioLimit={limits.audio} selectAudio={selectAudio} />
    </div>
    </GeminiProfileContext.Provider>
  </PlaybackContext.Provider>;
}
