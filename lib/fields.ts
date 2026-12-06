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
  const first = base.split(/\s*\|\s*/)[0];
  const typeBeat = first.match(/^(.+?)\s+type\s*beat(?:\s*[-–—]\s*(.+))?$/i);
  const references = base.match(/(?:refs?|referencias)\s*:\s*([^|]+)/i)?.[1].trim() ||
    typeBeat?.[1].split(/\s+(?:x|×|&|feat\.?|ft\.?)\s+/i).map(artist => artist.trim()).join(", ") || "";
  const bpmText = base.match(/(?<![\d.,])\b(\d{2,3}(?:[.,]\d+)?)\s*bpm\b/i)?.[1] ??
    base.match(/\bbpm\s*[:=-]?\s*(\d{2,3}(?:[.,]\d+)?)(?![\d.,])\b/i)?.[1];
  const bpm = Number(bpmText?.replace(",", "."));
  return {
    ...emptyFields(metadataLabels),
    title: (typeBeat?.[2] || first).trim(),
    bpm: bpm >= 20 && bpm <= 400 ? String(bpm) : "",
    key: base.match(/\b([A-G][#♯b♭]?\s*(?:minor|major|min|maj|menor|mayor))\b/i)?.[1] ?? base.match(/\b([A-G][#♯b♭]?m)\b/i)?.[1] ?? "",
    artist: base.match(/(?:artista|artist|productor|producer)\s*:\s*([^|]+)/i)?.[1].trim() ?? "",
    references,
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
