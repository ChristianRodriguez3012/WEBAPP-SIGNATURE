import type { VocalTrack } from "./tracks";

export type TranscriptionLanguage = "auto" | "es" | "en";

export type TranscribedWord = {
  id: string;
  lineId: string;
  trackId: string;
  text: string;
  start: number;
  end: number;
  confidence: number | null;
  validation: "unreviewed";
};

export type LocalTranscription = {
  language: string;
  device: "cpu" | "cuda";
  lines: { id: string; words: TranscribedWord[] }[];
};

export type TranscriptionProvider = {
  recognize(input: {
    tracks: { audio: string; trackId: VocalTrack }[];
    language: TranscriptionLanguage;
    signal: AbortSignal;
  }): Promise<LocalTranscription>;
};
