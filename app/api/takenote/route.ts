import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isLocalRequest, readMultipart, removeTemp } from "../../../lib/local-files";
import { probe } from "../../../lib/media-server";
import { separateFullMix } from "../../../lib/takenote/demucs";
import { fasterWhisper } from "../../../lib/takenote/faster-whisper";
import { maxTakeNoteAudioBytes, multitrackSlots, trackLabels, vocalTracks } from "../../../lib/takenote/tracks";

export const runtime = "nodejs";
let busy = false;

export async function POST(request: Request) {
  if (!isLocalRequest(request)) {
    return Response.json({ error: "Abre SIGNATURE en tu equipo para usar la transcripción local." }, { status: 403 });
  }
  if (busy) return Response.json({ error: "Ya hay una transcripción local en curso." }, { status: 409 });
  busy = true;
  let directory: string | undefined;
  try {
    directory = await mkdtemp(join(tmpdir(), "signature-takenote-"));
    const sizes = Object.fromEntries(["audio", ...multitrackSlots].map(slot => [slot, maxTakeNoteAudioBytes]));
    const { files, fields } = await readMultipart(request, directory, sizes, multitrackSlots.length,
      maxTakeNoteAudioBytes * multitrackSlots.length);

    const fullMix = fields.get("mode") === "full-mix";
    if (fullMix && (files.length !== 1 || files[0]?.field !== "audio")) {
      throw new Error("Carga un único archivo para Full Mix.");
    }
    const sources = new Map(files.map(file => [file.field === "audio" ? "lead-1" : file.field, file]));
    if (sources.size !== files.length) throw new Error("Selecciona un solo archivo por pista.");
    if (!sources.has("lead-1")) throw new Error("Selecciona al menos la voz principal 1.");

    for (const [trackId, file] of sources) {
      if (!Object.hasOwn(trackLabels, trackId)) throw new Error("Pista desconocida.");
      const label = trackLabels[trackId as keyof typeof trackLabels];
      const format = file.name.match(/\.(wav|mp3)$/i)?.[1].toLowerCase();
      if (!file.size || (format !== "wav" && format !== "mp3")) throw new Error(label + ": selecciona un WAV o MP3 válido.");
      const info = await probe(file.path, Infinity, format);
      if (format === "wav" ? !info.codec.startsWith("pcm_") : info.codec !== "mp3") {
        throw new Error(label + ": el contenido no coincide con el formato indicado.");
      }
    }

    const language = fields.get("language") ?? "auto";
    if (language !== "auto" && language !== "es" && language !== "en") throw new Error("Idioma no admitido.");
    const tracks = vocalTracks.flatMap(trackId => {
      const source = sources.get(trackId);
      return source ? [{ trackId, audio: source.path }] : [];
    });
    if (fullMix) {
      const format = /\.mp3$/i.test(files[0].name) ? "mp3" : "wav";
      tracks[0].audio = await separateFullMix(tracks[0].audio, format, directory, request.signal);
    }
    return Response.json(await fasterWhisper.recognize({ tracks, language, signal: request.signal }));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Falló la transcripción local." }, { status: 422 });
  } finally {
    if (directory) await removeTemp(directory);
    busy = false;
  }
}
