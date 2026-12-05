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
