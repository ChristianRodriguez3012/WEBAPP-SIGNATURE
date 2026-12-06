import { strToU8, zipSync } from "fflate";

export const exportFormats = ["txt", "lrc", "enhanced", "ttml", "srt", "vtt"] as const;
export type ExportFormat = typeof exportFormats[number];
export type ExportLine = {
  track: "lead-1" | "lead-2" | "adlib-1" | "adlib-2";
  text: string;
  start?: number;
  end?: number;
  words?: { text: string; start: number; end: number }[];
};
export type ExportProject = {
  name: string;
  title?: string;
  artist?: string;
  language?: string;
  lines: ExportLine[];
};

const xml = (text: string) => text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]!);
const caption = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const isTime = (time: number | undefined): time is number => typeof time === "number" && Number.isFinite(time) && time >= 0;
const pad = (value: number, digits = 2) => String(value).padStart(digits, "0");

function clock(seconds: number, format: "lrc" | "enhanced" | "srt" | "vtt") {
  const ms = Math.round(seconds * 1000);
  const minutes = Math.floor(ms / 60000);
  const tail = pad(Math.floor(ms / 1000) % 60);
  if (format === "lrc") {
    const cs = Math.round(seconds * 100);
    return pad(Math.floor(cs / 6000)) + ":" + pad(Math.floor(cs / 100) % 60) + "." + pad(cs % 100);
  }
  if (format === "enhanced") return pad(minutes) + ":" + tail + "." + pad(ms % 1000, 3);
  return pad(Math.floor(minutes / 60)) + ":" + pad(minutes % 60) + ":" + tail +
    (format === "srt" ? "," : ".") + pad(ms % 1000, 3);
}

export function exportLyrics(project: ExportProject, format: ExportFormat) {
  const lines = project.lines.filter(line => line.text.trim());
  if (!lines.length) throw new Error("Añade letra para exportar.");
  if (format === "txt") return lines.map(line => line.text).join("\n") + "\n";
  if (lines.some(line => !isTime(line.start))) throw new Error("Añade marcas de inicio antes de exportar la letra sincronizada.");
  const timed = [...lines] as (ExportLine & { start: number })[];
  timed.sort((a, b) => a.start - b.start);
  if (format === "lrc" || format === "enhanced") {
    const metadata = ([["ti", project.title], ["ar", project.artist]] as const)
      .flatMap(([tag, value]) => value?.trim() ? ["[" + tag + ":" + value.replace(/[\r\n\]]/g, " ") + "]"] : []);
    return [...metadata, ...timed.map(line => {
      const text = format === "enhanced" && line.words?.length
        ? line.words.map(word => "<" + clock(word.start, "enhanced") + ">" + word.text).join(" ")
        : line.text;
      return "[" + clock(line.start, format) + "]" + text;
    })].join("\n") + "\n";
  }
  const cues = timed.map(line => {
    if (!isTime(line.end) || Math.round(line.end * 1000) <= Math.round(line.start * 1000)) {
      throw new Error("Cada línea necesita un inicio y un final válidos para este formato.");
    }
    return { ...line, end: line.end };
  });
  if (format === "ttml") {
    const tracks = [...new Set(cues.map(line => line.track))];
    const agents = tracks.map(track =>
      '<ttm:agent xml:id="' + track + '" type="person"/>').join("");
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata" xml:lang="' +
      xml(project.language || "und") + '"><head><metadata>' + agents + '</metadata></head><body><div>\n' +
      cues.map(line => {
        const role = line.track.startsWith("adlib") ? "x-adlib" : "x-lead";
        const text = line.words?.length ? line.words.map(word =>
          '<span begin="' + clock(word.start, "vtt") + '" end="' + clock(word.end, "vtt") + '">' + xml(word.text) + '</span>').join(" ")
          : xml(line.text);
        return '<p begin="' + clock(line.start, "vtt") + '" end="' + clock(line.end, "vtt") +
          '" ttm:agent="' + line.track + '" ttm:role="' + role + '">' + text + '</p>';
      }).join("\n") + "\n</div></body></tt>\n";
  }
  const body = cues.map((line, index) => [
    String(index + 1), clock(line.start, format) + " --> " + clock(line.end, format),
    caption(line.text.replace(/\n\s*\n/g, "\n")),
  ].join("\n")).join("\n\n") + "\n";
  return format === "vtt" ? "WEBVTT\n\n" + body : body;
}

export function exportFilename(name: string, format: ExportFormat) {
  const safe = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim().replace(/^\.+|\.+$/g, "") || "letra";
  return safe + (format === "enhanced" ? "-palabras.lrc" : "." + format);
}

export function exportLyricsZip(project: ExportProject, formats: readonly ExportFormat[], layers: "leads" | "all" | "separate") {
  const lines = project.lines.filter(line => line.text.trim());
  const projects = layers === "separate" ? [...new Set(lines.map(line => line.track))].map(track => ({
    ...project, name: project.name + "-" + track, lines: lines.filter(line => line.track === track),
  })) : [{ ...project, lines: layers === "leads" ? lines.filter(line => line.track.startsWith("lead")) : lines }];
  if (!formats.length || !projects.length) throw new Error("Selecciona formatos y capas con letra.");
  return zipSync(Object.fromEntries(projects.flatMap(item => formats.map(format => [
    exportFilename(item.name, format), strToU8(exportLyrics(item, format)),
  ]))));
}
