import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encode, inputArgs, measure, probe } from "../../../lib/media-server";
import { getLimits, MiB } from "../../../lib/limits";

let busy = false;

export async function POST(request: Request) {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  if (process.env.SIGNATURE_LOCAL_MEDIA !== "1" || !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
      (origin && origin !== "http://" + host)) {
    return Response.json({ error: "El procesamiento FFmpeg está disponible al iniciar SIGNATURE en tu PC con start-local.bat." }, { status: 403 });
  }
  const limits = getLimits();
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length <= 0 || length > (limits.audio + limits.image) * MiB + 65536) {
    return Response.json({ error: "Solicitud vacía o fuera del límite." }, { status: 413 });
  }
  if (busy) return Response.json({ error: "Hay otro proceso de audio en curso. Reintenta al terminar." }, { status: 409 });
  busy = true;
  let directory: string | undefined;
  try {
    const form = await request.formData();
    const action = form.get("action");
    if (action !== "video" && action !== "stamp" && action !== "measure" && action !== "level") {
      throw new Error("Operación desconocida.");
    }
    const audio = form.get("audio");
    const cover = form.get("cover");
    if (!(audio instanceof File) || !audio.size || audio.size > limits.audio * MiB || !/\.(wav|mp3)$/i.test(audio.name)) {
      throw new Error("Selecciona un WAV o MP3 dentro del límite.");
    }
    const wav = /\.wav$/i.test(audio.name);
    if (["measure", "level"].includes(String(action)) && !wav) throw new Error("LEVEL requiere WAV.");
    directory = await mkdtemp(join(tmpdir(), "signature-"));
    const input = join(directory, wav ? "input.wav" : "input.mp3");
    await writeFile(input, Buffer.from(await audio.arrayBuffer()));
    const audioFormat = wav ? "wav" : "mp3";
    const audioArgs = inputArgs(input, audioFormat);
    const codec = await probe(input, limits.duration, audioFormat);
    if (wav ? !codec.startsWith("pcm_") : codec !== "mp3") throw new Error("Usa WAV PCM o MPEG Layer III.");
    let output: string;
    let mime: string;
    let levelInfo: Awaited<ReturnType<typeof measure>> | undefined;
    let gain: number | undefined;
    let coverPath: string | undefined;
    if ((action === "video" || action === "stamp") && cover instanceof File) {
      if (!cover.size || cover.size > limits.image * MiB || !/\.(png|jpe?g)$/i.test(cover.name)) throw new Error("Selecciona JPG o PNG dentro del límite.");
      const png = /\.png$/i.test(cover.name);
      coverPath = join(directory, png ? "cover.png" : "cover.jpg");
      await writeFile(coverPath, Buffer.from(await cover.arrayBuffer()));
      await probe(coverPath, limits.duration, png ? "png_pipe" : "jpeg_pipe");
    }
    switch (action) {
      case "video":
        if (!coverPath) throw new Error("Selecciona una portada.");
        output = join(directory, "video.mp4");
        mime = "video/mp4";
        await encode([...audioArgs, ...inputArgs(coverPath, "image2", ["-pattern_type", "none", "-loop", "1", "-framerate", "2"]),
          "-map", "1:v:0", "-map", "0:a:0", "-vf",
          "scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1",
          "-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p",
          "-c:a", "aac", "-b:a", "256k", "-shortest", "-movflags", "+faststart", output]);
        break;
      case "stamp": {
        output = join(directory, wav ? "stamped.wav" : "stamped.mp3");
        mime = wav ? "audio/wav" : "audio/mpeg";
        const fields = JSON.parse(String(form.get("fields") ?? "{}"));
        const tags = Object.entries({ title: "title", artist: "artist", genre: "genre", bpm: "TBPM", key: "TKEY" })
          .flatMap(([key, tag]) => {
            const value = fields[key];
            return typeof value === "string" && value.trim() && value.length <= 1000 && (wav ? !["bpm", "key"].includes(key) : true)
              ? ["-metadata", tag + "=" + value.replace(/\0/g, "")] : [];
          });
        const attach = wav ? undefined : coverPath;
        await encode([...audioArgs, ...(attach ? inputArgs(attach, "image2", ["-pattern_type", "none"]) : []), "-map", "0:a:0",
          ...(attach ? ["-map", "1:v:0", "-disposition:v:0", "attached_pic"] : !wav ? ["-map", "0:v:0?"] : []),
          "-map_metadata", "0", "-c", "copy", ...(!wav ? ["-id3v2_version", "3"] : []), ...tags, output]);
        break;
      }
      case "measure":
        return Response.json(await measure(input));
      case "level": {
        const target = Number(form.get("target") ?? NaN);
        const ceiling = Number(form.get("ceiling") ?? NaN);
        if (!Number.isFinite(target) || target < -36 || target > -2 || !Number.isFinite(ceiling) || ceiling < -12 || ceiling > 0) {
          throw new Error("Objetivo válido: −36 a −2 LUFS. Techo válido: −12 a 0 dBTP.");
        }
        const original = await measure(input);
        gain = Math.min(target - original.integrated, ceiling - original.truePeak - 0.2);
        if (Math.abs(gain) < 0.05) throw new Error("El ajuste calculado es inferior a 0.05 dB. Cambia el perfil para generar otra versión.");
        output = join(directory, "level.wav");
        mime = "audio/wav";
        await encode([...audioArgs, "-vn", "-af", "volume=" + gain.toFixed(4) + "dB", "-c:a", "pcm_s24le", output]);
        levelInfo = await measure(output);
        if (levelInfo.truePeak > ceiling) throw new Error("La copia superó el techo de pico verdadero. Elige un techo más bajo y reintenta.");
        break;
      }
    }
    const bytes = await readFile(/*turbopackIgnore: true*/ output);
    return new Response(bytes, { headers: {
      "Content-Type": mime,
      ...(levelInfo ? { "X-Signature-Level": JSON.stringify(levelInfo), "X-Signature-Gain": String(gain) } : {}),
    } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Falló el procesamiento." }, { status: 422 });
  } finally {
    try {
      if (directory) await rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    } catch {
      console.warn("SIGNATURE no pudo eliminar los archivos temporales del último proceso.");
    } finally { busy = false; }
  }
}
