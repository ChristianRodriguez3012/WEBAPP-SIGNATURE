import { execFile } from "node:child_process";
import { access, link } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export async function separateFullMix(audio: string, format: "wav" | "mp3", directory: string, signal: AbortSignal) {
  const root = process.cwd();
  const model = resolve(/*turbopackIgnore: true*/ process.env.TAKENOTE_DEMUCS_MODELS || join(root, "models", "demucs"));
  const python = process.env.TAKENOTE_DEMUCS_PYTHON || (process.platform === "win32"
    ? join(root, ".venv-demucs", "Scripts", "python.exe")
    : join(root, ".venv-demucs", "bin", "python"));
  try {
    await Promise.all([access(join(model, "955717e8-8726e21a.th")), access(python)]);
  } catch {
    throw new Error("Instala Demucs y el modelo HTDemucs para abrir una mezcla completa. Consulta el README.");
  }
  const input = join(directory, "full-mix." + format);
  await link(audio, input);
  try {
    await run(python, [
      "-m", "demucs", "-n", "955717e8", "--repo", model, "--two-stems", "vocals",
      "--device", "cpu", "--jobs", "0", "--out", directory, input,
    ], { signal, windowsHide: true, maxBuffer: 4 * 1024 * 1024, cwd: directory });
    const output = join(directory, "955717e8", "full-mix", "vocals.wav");
    await access(output);
    return output;
  } catch (error) {
    if (signal.aborted) throw new Error("Separación cancelada.");
    console.error("TAKENOTE Demucs:", error instanceof Error && "stderr" in error ? error.stderr : error);
    throw new Error("Demucs no pudo separar la mezcla. Revisa la instalación y el espacio temporal.");
  }
}
