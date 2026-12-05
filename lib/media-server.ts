import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execute = promisify(execFile);
const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
const ffprobe = process.env.FFPROBE_PATH || "ffprobe";

async function run(binary: string, args: string[]) {
  try {
    return await execute(binary, args, { timeout: 180000, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { stderr?: string; killed?: boolean };
    if (failure.code === "ENOENT") throw new Error("FFmpeg y ffprobe deben estar instalados y disponibles en PATH.");
    if (failure.killed) throw new Error("FFmpeg agotó el tiempo de procesamiento.");
    if (/no space|cannot allocate memory/i.test(failure.stderr ?? "")) throw new Error("Espacio o memoria insuficientes.");
    throw new Error("FFmpeg no pudo procesar el archivo. Comprueba el formato, la integridad y los códecs instalados.");
  }
}

export function encode(args: string[]) {
  return run(ffmpeg, ["-nostdin", "-hide_banner", "-y", ...args]);
}

export async function probe(input: string, maxDuration: number, expected: "audio" | "video") {
  const { stdout } = await run(ffprobe, [
    "-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name,channels,width,height",
    "-of", "json", input,
  ]);
  const data = JSON.parse(stdout);
  const stream = data.streams?.find((item: { codec_type: string }) => item.codec_type === expected);
  if (!stream) throw new Error(expected === "audio" ? "El archivo no contiene audio válido." : "Portada inválida.");
  if (expected === "video") {
    if (!["png", "mjpeg"].includes(stream.codec_name) || stream.width * stream.height > 16_000_000) {
      throw new Error("La portada debe ser PNG/JPG de hasta 16 megapíxeles.");
    }
  } else {
    const duration = Number(data.format?.duration);
    if (!Number.isFinite(duration) || duration <= 0 || duration > maxDuration) {
      throw new Error("Duración de audio inválida o superior a " + maxDuration + " segundos.");
    }
    if (stream.channels < 1 || stream.channels > 2) throw new Error("Solo se admite audio mono o estéreo.");
  }
  return stream.codec_name as string;
}

export async function measure(input: string) {
  const result = await encode(["-i", input, "-vn", "-af", "ebur128=peak=sample+true", "-f", "null", "-"]);
  const log = result.stderr;
  const summary = log.slice(log.lastIndexOf("Summary:"));
  const number = (pattern: RegExp, source = summary) => {
    const capture = source.match(pattern)?.[1];
    return capture && Number.isFinite(Number(capture)) ? Number(capture) : null;
  };
  const short = [...log.matchAll(/\bS:\s*(-?[\d.]+)\s+I:/g)].map(match => Number(match[1])).filter(value => value > -70);
  const integrated = number(/\bI:\s*(-?[\d.]+)\s+LUFS/);
  const sample = number(/Sample peak:\s+Peak:\s*(-?[\d.]+)/i);
  const truePeak = number(/True peak:\s+Peak:\s*(-?[\d.]+)/i);
  if (integrated === null || integrated <= -70 || sample === null || truePeak === null) {
    throw new Error("Silencio, nivel inferior a la puerta de medición o duración insuficiente para medir LUFS.");
  }
  return { integrated, sample, truePeak, short: short.at(-1) ?? null, range: number(/\bLRA:\s*(-?[\d.]+)\s+LU/), fullScale: sample >= 0 };
}
