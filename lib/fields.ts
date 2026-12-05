export const metadataLabels = {
  title: "Título", artist: "Artista / productor", references: "Referencias",
  genre: "Género", bpm: "BPM", key: "Tonalidad",
};
export const youtubeLabels = {
  title: "Título", description: "Descripción", tags: "Tags", hashtags: "Hashtags",
};
export const sleeveLabels = {
  references: "Referencias", genre: "Género", mood: "Atmósfera", prompt: "Prompt",
};
export const transcriptionLabels = { lyrics: "Letra", lrc: "Marcas LRC", language: "Idioma", notes: "Observaciones" };
export type Fields = Record<string, string>;

export function emptyFields(labels: Fields): Fields {
  return Object.fromEntries(Object.keys(labels).map(key => [key, ""]));
}

export function extractName(name: string): Fields {
  const base = name.replace(/\.(mp3|wav)$/i, "").replace(/_/g, " ").trim();
  return {
    ...emptyFields(metadataLabels),
    title: base.split(/\s*\|\s*/)[0].trim(),
    bpm: base.match(/\b(\d{2,3})\s*bpm\b/i)?.[1] ?? "",
    key: base.match(/\b([A-G][#♯b♭]?\s*(?:minor|major|min|maj|menor|mayor))\b/i)?.[1] ?? "",
    artist: base.match(/(?:artista|artist|productor|producer)\s*:\s*([^|]+)/i)?.[1].trim() ?? "",
    references: base.match(/(?:refs?|referencias)\s*:\s*([^|]+)/i)?.[1].trim() ?? "",
    genre: base.match(/(?:genre|género)\s*:\s*([^|]+)/i)?.[1].trim() ?? "",
  };
}

export function youtubeDraft(data: Fields): Fields {
  const keywords = [data.title, data.genre, ...data.references.split(",")].map(term => term.trim()).filter(Boolean);
  return {
    title: data.title,
    description: [data.title, data.artist, data.genre, data.bpm && data.bpm + " BPM", data.key].filter(Boolean).join("\n"),
    tags: [...new Set(keywords)].join(", "),
    hashtags: data.genre ? "#" + data.genre.replace(/[^\p{L}\p{N}]/gu, "") : "",
  };
}
