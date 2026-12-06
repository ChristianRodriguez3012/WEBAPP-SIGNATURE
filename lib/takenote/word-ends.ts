export function readWordEnds(raw?: string): Record<string, number> {
  if (!raw) return {};
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data)) return {};
    return Object.fromEntries(Object.entries(data).filter(([, end]) =>
      typeof end === "number" && Number.isFinite(end) && end >= 0));
  } catch {
    return {};
  }
}

export function wordEndKey(line: number, word: number, start: number, text: string) {
  return JSON.stringify([line, word, Math.round(start * 1000), text.trim()]);
}
