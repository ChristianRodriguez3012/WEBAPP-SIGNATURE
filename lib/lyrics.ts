const timestamp = "(\\d{2,}):([0-5]\\d)(?:\\.(\\d{1,3}))?";
const lineMark = new RegExp("^\\[" + timestamp + "\\]\\s*");
const wordMark = new RegExp("<" + timestamp + ">", "g");

type Word = { text: string; time: number | null };
type LyricLine = { time: number | null; words: Word[] };

function seconds(match: RegExpMatchArray) {
  return Number(match[1]) * 60 + Number(match[2]) + Number("0." + (match[3] ?? "0"));
}

export function parseLyrics(lrc: string, plain = ""): LyricLine[] {
  const lines = lrc.split(/\r?\n/).map(line => {
    const start = line.match(lineMark);
    if (!start) return null;
    const time = seconds(start);
    const content = line.slice(start[0].length);
    const marks = [...content.matchAll(wordMark)];
    const words: Word[] = [];
    const first = content.slice(0, marks[0]?.index ?? content.length);
    if (first) words.push({ text: first, time: null });
    let previous = time;
    for (const [index, mark] of marks.entries()) {
      const text = content.slice(mark.index! + mark[0].length, marks[index + 1]?.index ?? content.length);
      const at = seconds(mark);
      if (text) words.push({ text, time: at >= previous ? at : null });
      previous = Math.max(previous, at);
    }
    return { time, words };
  }).filter((line): line is { time: number; words: Word[] } => line !== null);
  if (lines.length) return lines.sort((a, b) => a.time - b.time);
  return plain.split(/\r?\n/).filter(line => line.trim()).map(text => ({ time: null, words: [{ text, time: null }] }));
}

export const hasLineTime = (line: string) => lineMark.test(line.trimStart());
export const cleanLrc = (text: string) => text.replace(wordMark, "");

export function formatMark(seconds: number) {
  const cents = Math.floor(Math.max(seconds, 0) * 100);
  return String(Math.floor(cents / 6000)).padStart(2, "0") + ":" +
    String(Math.floor(cents / 100) % 60).padStart(2, "0") + "." + String(cents % 100).padStart(2, "0");
}

export const lyricLanguages = { auto: "Detectar automáticamente", es: "Español", en: "Inglés", pt: "Portugués", fr: "Francés", it: "Italiano", ko: "Coreano", ja: "Japonés" };

export function timedLyricRows(lrc: string) {
  return lrc.split(/\r?\n/).flatMap((text, row) => {
    const mark = text.match(lineMark);
    return mark ? [{ row, mark, time: seconds(mark) }] : [];
  }).sort((a, b) => a.time - b.time);
}

export function replaceLyricWord(lrc: string, plain: string, lineIndex: number, wordIndex: number, replacement: string, operation: "replace" | "insert" | "remove" = "replace", insertedAt?: number) {
  const lines = lrc.split(/\r?\n/);
  const timed = timedLyricRows(lrc);
  const substitute = (text: string) => text.replace(/^(\s*)[\s\S]*?(\s*)$/, (_, before, after) => before + replacement + after);
  if (!timed.length) {
    const rows = plain.split(/\r?\n/);
    const row = rows.map((text, index) => text.trim() ? index : -1).filter(index => index >= 0)[lineIndex];
    if (row === undefined || wordIndex !== 0) return;
    if (operation === "remove") rows.splice(row, 1);
    else if (operation === "insert") rows.splice(row + 1, 0, replacement);
    else rows[row] = substitute(rows[row]);
    return { lrc, lyrics: rows.join("\n") };
  }
  const item = timed[lineIndex];
  if (!item) return;
  const raw = lines[item.row];
  const content = raw.slice(item.mark[0].length);
  const markers = [...content.matchAll(wordMark)];
  const ranges = [];
  const firstEnd = markers[0]?.index ?? content.length;
  if (firstEnd > 0) ranges.push({ start: 0, end: firstEnd, markerStart: 0 });
  for (const [index, marker] of markers.entries()) {
    const start = marker.index + marker[0].length;
    const end = markers[index + 1]?.index ?? content.length;
    if (start < end) ranges.push({ start, end, markerStart: marker.index });
  }
  const range = ranges[wordIndex];
  if (!range) return;
  if (operation === "insert") {
    if (insertedAt === undefined) return;
    const ms = Math.round(insertedAt * 1000);
    const stamp = String(Math.floor(ms / 60000)).padStart(2, "0") + ":" +
      String(Math.floor(ms / 1000) % 60).padStart(2, "0") + "." + String(ms % 1000).padStart(3, "0");
    lines[item.row] = item.mark[0] + content.slice(0, range.end).trimEnd() + " <" + stamp + ">" +
      replacement + (range.end < content.length ? " " : "") + content.slice(range.end);
  } else if (operation === "remove") {
    const remaining = content.slice(0, range.markerStart) + content.slice(range.end);
    lines[item.row] = cleanLrc(remaining).trim() ? item.mark[0] + remaining : "";
  } else {
    lines[item.row] = item.mark[0] + content.slice(0, range.start) +
      substitute(content.slice(range.start, range.end)) + content.slice(range.end);
  }
  const updated = lines.join("\n");
  const originalText = cleanLrc(content).trim();
  const replacementText = cleanLrc(lines[item.row].slice(item.mark[0].length)).trim();
  const plainRows = plain.split(/\r?\n/);
  const plainIndex = plainRows[lineIndex]?.trim() === originalText ? lineIndex :
    plainRows.findIndex(text => text.trim() === originalText);
  if (plainIndex >= 0) plainRows[plainIndex] = replacementText;
  const lyrics = plain.trim() ? plainRows.join("\n") : parseLyrics(updated).map(line =>
    line.words.map(word => word.text).join("").trim()).join("\n");
  return { lrc: updated, lyrics };
}
