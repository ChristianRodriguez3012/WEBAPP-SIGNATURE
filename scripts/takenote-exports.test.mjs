import assert from "node:assert/strict";
import test from "node:test";
import { unzipSync, strFromU8 } from "fflate";
import { exportFormats, exportLyrics, exportLyricsZip } from "../lib/takenote/exports.ts";

const project = {
  name: "Mi / mezcla",
  language: "es",
  title: "Árbol",
  lines: [
    { track: "lead-1", text: "Árbol & mar", start: 59.996, end: 62,
      words: [{ text: "Árbol", start: 59.996, end: 61 }, { text: "& mar", start: 61, end: 62 }] },
    { track: "adlib-1", text: "<Ey>", start: 61.4, end: 62.5 },
  ],
};

test("formats centisecond rollover and keeps word-level precision", () => {
  assert.match(exportLyrics(project, "lrc"), /\[01:00\.00\]Árbol & mar/);
  assert.match(exportLyrics(project, "enhanced"), /<00:59\.996>Árbol <01:01\.000>& mar/);
});

test("preserves overlap and escapes markup in timed subtitle formats", () => {
  assert.match(exportLyrics(project, "srt"), /00:00:59,996 --> 00:01:02,000/);
  assert.match(exportLyrics(project, "vtt"), /^WEBVTT\n\n[\s\S]*&lt;Ey&gt;/);
  const ttml = exportLyrics(project, "ttml");
  assert.match(ttml, /ttm:agent="adlib-1" ttm:role="x-adlib"/);
  assert.match(ttml, /<span begin="00:01:01\.000" end="00:01:02\.000">&amp; mar<\/span>/);
  assert.throws(() => exportLyrics({ ...project, lines: [{ ...project.lines[0], end: 3 }] }, "srt"), /inicio y un final/);
});

test("exports six distinct formats and can separate or omit ad-libs", () => {
  const all = unzipSync(exportLyricsZip(project, exportFormats, "all"));
  assert.equal(Object.keys(all).length, 6);
  assert.ok(Object.keys(all).every(name => name.startsWith("Mi _ mezcla")));
  const leads = Object.values(unzipSync(exportLyricsZip(project, ["txt"], "leads")));
  assert.equal(strFromU8(leads[0]), "Árbol & mar\n");
  const separated = unzipSync(exportLyricsZip(project, ["txt"], "separate"));
  assert.equal(strFromU8(separated["Mi _ mezcla-adlib-1.txt"]), "<Ey>\n");
});
