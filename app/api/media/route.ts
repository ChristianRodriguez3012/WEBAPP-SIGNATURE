import { mkdtemp, stat, rename, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encode, inputArgs, measure, probe } from "../../../lib/media-server";
import { analysisSampleRate, analyzeMusic, minimumMusicSeconds } from "../../../lib/music-analysis";
import { getLimits, MiB } from "../../../lib/limits";
import { isLocalRequest, localDownload, readMultipart, removeTemp } from "../../../lib/local-files";

let busy = false;

export async function POST(request: Request) {
  if (!isLocalRequest(request)) {
    return Response.json({ error: "Abre SIGNATURE en tu equipo con start-local.bat para procesar archivos con FFmpeg." }, { status: 403 });
  }
  if (busy) return Response.json({ error: "Hay otro proceso de audio en curso. Reintenta al terminar." }, { status: 409 });
  busy = true;
  let directory: string | undefined;
  let streaming = false;
  const limits = getLimits();
  try {
    directory = await mkdtemp(join(tmpdir(), "signature-media-"));
    const { fields, files } = await readMultipart(request, directory, { audio: limits.audio * MiB, cover: limits.image * MiB }, 2, (limits.audio + limits.image) * MiB);
    const action = fields.get("action");
    if (action !== "video" && action !== "stamp" && action !== "measure" && action !== "level" && action !== "prepare" && action !== "music-info") {
      throw new Error("Operación desconocida.");
    }
    const audio = files.find(file => file.field === "audio");
    const cover = files.find(file => file.field === "cover");
    const allowedAudio = action === "music-info" ? /\.(wav|mp3|flac)$/i : /\.(wav|mp3)$/i;
    if (!audio?.size || !allowedAudio.test(audio.name) || files.filter(file => file.field === "audio").length !== 1) {
      throw new Error("Selecciona un WAV o MP3 válido.");
    }
    const wav = /\.wav$/i.test(audio.name);
    if ((action === "measure" || action === "level") && !wav) throw new Error("LEVEL requiere WAV.");
    const input = audio.path;
    const audioFormat = wav ? "wav" : /\.flac$/i.test(audio.name) ? "flac" : "mp3";
    const audioArgs = inputArgs(input, audioFormat);
    const info = await probe(input, limits.duration, audioFormat);
    if (wav ? !info.codec.startsWith("pcm_") : info.codec !== audioFormat) throw new Error("Usa un audio compatible con el formato indicado.");
    let output: string;
    let mime: string;
    let headers: Record<string, string> = {};
    let coverPath: string | undefined;
    if ((action === "video" || action === "stamp") && cover) {
      if (!cover.size || !/\.(png|jpe?g)$/i.test(cover.name)) throw new Error("Selecciona una portada PNG o JPG.");
      const png = /\.png$/i.test(cover.name);
      coverPath = join(directory, png ? "cover.png" : "cover.jpg");
      await rename(cover.path, coverPath);
      await probe(coverPath, limits.duration, png ? "png_pipe" : "jpeg_pipe");
    }
    switch (action) {
      case "video": {
        if (!coverPath) throw new Error("Selecciona una portada.");
        const [width, height] = fields.get("resolution") === "720" ? [1280, 720] : [1920, 1080];
        output = join(directory, "video.mp4");
        mime = "video/mp4";
        await encode([...audioArgs, ...inputArgs(coverPath, "image2", ["-pattern_type", "none", "-framerate", "24"]),
          "-map", "1:v:0", "-map", "0:a:0", "-vf",
          `scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,loop=loop=-1:size=1:start=0`,
          "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-crf", "17", "-pix_fmt", "yuv420p",
          "-c:a", "aac", "-profile:a", "aac_low", "-b:a", info.channels === 1 ? "192k" : "384k", "-ar", "48000",
          "-shortest", "-movflags", "+faststart", output]);
        break;
      }
      case "stamp": {
        output = join(directory, wav ? "stamped.wav" : "stamped.mp3");
        mime = wav ? "audio/wav" : "audio/mpeg";
        const data = JSON.parse(fields.get("fields") || "{}");
        if (!data || typeof data !== "object") throw new Error("Etiquetas inválidas.");
        const tags = Object.entries({ title: "title", artist: "artist", genre: "genre", bpm: "TBPM", key: "TKEY" })
          .flatMap(([key, tag]) => {
            const value = data[key];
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
      case "music-info": {
        if (info.duration < minimumMusicSeconds) throw new Error("Selecciona al menos seis segundos de música.");
        const pcm = join(directory, "music-analysis.s16le");
        const mix = info.channels === 2 ? ["-af", "pan=mono|c0=0.55*c0+0.45*c1"] : [];
        await encode([...audioArgs, "-vn", ...mix, "-ar", String(analysisSampleRate), "-ac", "1", "-t", String(limits.duration),
          "-c:a", "pcm_s16le", "-f", "s16le", pcm]);
        const bytes = await readFile(/*turbopackIgnore: true*/ pcm);
        const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const samples = new Float32Array(Math.floor(data.byteLength / 2));
        for (let i = 0; i < samples.length; i++) samples[i] = data.getInt16(i * 2, true) / 32768;
        return Response.json(analyzeMusic(samples));
      }
      case "prepare":
        output = join(directory, "voz.mp3");
        mime = "audio/mpeg";
        await encode([...audioArgs, "-vn", "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", "64k", "-ac", "1", "-ar", "24000", output]);
        if ((await stat(/*turbopackIgnore: true*/ output)).size > limits.transcription * MiB) throw new Error("La copia de voz supera el límite de transcripción. Reduce la duración o divide el audio.");
        break;
      case "level": {
        const target = Number(fields.get("target") ?? NaN);
        const ceiling = Number(fields.get("ceiling") ?? NaN);
        if (!Number.isFinite(target) || target < -36 || target > -2 || !Number.isFinite(ceiling) || ceiling < -12 || ceiling > 0) {
          throw new Error("Objetivo válido: −36 a −2 LUFS. Techo válido: −12 a 0 dBTP.");
        }
        const original = await measure(input);
        const gain = Math.min(target - original.integrated, ceiling - original.truePeak - 0.2);
        if (Math.abs(gain) < 0.05) throw new Error("El ajuste calculado es inferior a 0.05 dB. Cambia el perfil.");
        output = join(directory, "level.wav");
        mime = "audio/wav";
        await encode([...audioArgs, "-vn", "-af", "volume=" + gain.toFixed(4) + "dB", "-c:a", "pcm_s24le", output]);
        const { series: _series, ...result } = await measure(output);
        if (result.truePeak > ceiling) throw new Error("La copia superó el techo de pico verdadero. Elige un techo más bajo.");
        headers = { "X-Signature-Level": JSON.stringify(result), "X-Signature-Gain": String(gain) };
        break;
      }
    }
    const size = (await stat(/*turbopackIgnore: true*/ output)).size;
    const response = localDownload(output, directory, { "Content-Type": mime, "Content-Length": String(size), ...headers });
    streaming = true;
    return response;
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Falló el procesamiento." }, { status: 422 });
  } finally {
    if (directory && !streaming) await removeTemp(directory);
    busy = false;
  }
}
