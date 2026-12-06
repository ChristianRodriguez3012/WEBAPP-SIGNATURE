import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import type { LocalTranscription, TranscriptionProvider } from "./transcription";

const run = promisify(execFile);

export const fasterWhisper: TranscriptionProvider = {
  async recognize({ tracks, language, signal }) {
    const root = process.cwd();
    const model = resolve(/*turbopackIgnore: true*/ process.env.TAKENOTE_WHISPER_MODEL || join(root, "models", "faster-whisper-small"));
    const python = process.env.TAKENOTE_PYTHON || (process.platform === "win32"
      ? join(root, ".venv-takenote", "Scripts", "python.exe")
      : join(root, ".venv-takenote", "bin", "python"));
    try {
      await access(join(model, "model.bin"));
    } catch {
      throw new Error("Falta el modelo local de TAKENOTE. Instálalo siguiendo el README.");
    }
    try {
      const { stdout } = await run(python, [
        join(root, "scripts", "takenote-transcribe.py"), language, model, ...tracks.flatMap(({ audio, trackId }) => ["--track", trackId, audio]),
      ], { signal, maxBuffer: 24 * 1024 * 1024, windowsHide: true });
      return JSON.parse(stdout) as LocalTranscription;
    } catch (error) {
      if (signal.aborted) throw new Error("Transcripción cancelada.");
      console.error("TAKENOTE Faster-Whisper:", error instanceof Error && "stderr" in error ? error.stderr : error);
      throw new Error("Faster-Whisper no pudo procesar el audio. Revisa la instalación de Python y del modelo local.");
    }
  },
};
