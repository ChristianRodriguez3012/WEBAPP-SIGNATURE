export const vocalTracks = ["lead-1", "lead-2", "adlib-1", "adlib-2"] as const;
export type VocalTrack = typeof vocalTracks[number];

export const trackLabels = {
  instrumental: "Instrumental",
  "lead-1": "Voz principal 1",
  "lead-2": "Voz principal 2",
  "adlib-1": "Ad-libs 1",
  "adlib-2": "Ad-libs 2",
} as const;

export const multitrackSlots = ["instrumental", ...vocalTracks] as const;
export const maxTakeNoteAudioBytes = 0xffffffff;
