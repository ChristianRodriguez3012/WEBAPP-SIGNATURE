import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isLocalRequest, readMultipart, removeTemp } from "../../../lib/local-files";
import { probe } from "../../../lib/media-server";
import { fasterWhisper } from "../../../lib/takenote/faster-whisper";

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
    // RIFF WAV's container size is stored as an unsigned 32-bit value.
    const maxBytes = 0xffffffff;
    const { files, fields } = await readMultipart(request, directory, { audio: maxBytes }, 1, maxBytes);
    const audio = files[0];
    const format = audio?.name.match(/\.(wav|mp3)$/i)?.[1].toLowerCase();
    if (!audio?.size || (format !== "wav" && format !== "mp3")) throw new Error("Selecciona un WAV o MP3 válido.");
    const info = await probe(audio.path, Infinity, format);
    if (format === "wav" ? !info.codec.startsWith("pcm_") : info.codec !== "mp3") {
      throw new Error("El contenido no coincide con el formato indicado.");
    }
    const language = fields.get("language") ?? "auto";
    if (language !== "auto" && language !== "es" && language !== "en") throw new Error("Idioma no admitido.");
    const result = await fasterWhisper.recognize({ audio: audio.path, language, trackId: "lead", signal: request.signal });
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Falló la transcripción local." }, { status: 422 });
  } finally {
    if (directory) await removeTemp(directory);
    busy = false;
  }
}
