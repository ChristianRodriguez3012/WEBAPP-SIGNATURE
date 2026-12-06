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

export function isVocalTrack(value: unknown): value is VocalTrack {
  return vocalTracks.some(track => track === value);
}

export function readLyricTracks(raw?: string): (VocalTrack | undefined)[] {
  if (!raw) return [];
  try {
    const tracks: unknown = JSON.parse(raw);
    return Array.isArray(tracks) ? tracks.map(track => isVocalTrack(track) ? track : undefined) : [];
  } catch {
    return [];
  }
}
