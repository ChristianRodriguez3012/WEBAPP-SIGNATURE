"use client";

import { createContext, useContext } from "react";

export const PlaybackContext = createContext<{
  selectAudio: (file: File) => void;
  pauseMonitor: () => void;
} | null>(null);

export const usePlayback = () => useContext(PlaybackContext);
