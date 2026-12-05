import { MiB } from "./limits";

export function fileCheck(file: File, pattern: RegExp, limit: number) {
  if (!pattern.test(file.name)) throw new Error("Formato incompatible: " + file.name);
  if (!file.size || file.size > limit * MiB) throw new Error("Archivo vacío o superior a " + limit + " MiB.");
}

export function durationOf(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement("audio");
    const url = URL.createObjectURL(file);
    function finish(duration?: number) {
      clearTimeout(timeout);
      audio.onloadedmetadata = audio.onerror = null;
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
      if (duration && Number.isFinite(duration)) resolve(duration);
      else reject(new Error("No se pudo leer la duración. El audio puede estar corrupto o ser incompatible."));
    }
    const timeout = setTimeout(() => finish(), 8000);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => finish(audio.duration);
    audio.onerror = () => finish();
    audio.src = url;
  });
}

export async function request(path: "ai" | "media", payload: FormData | object) {
  let response: Response;
  try {
    response = await fetch("/api/" + path, payload instanceof FormData ? {
      method: "POST", body: payload,
    } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  } catch {
    throw new Error("Se perdió la conexión con SIGNATURE. Comprueba que el servidor siga abierto y reintenta.");
  }
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error ?? "Falló la solicitud. Comprueba la conexión e inténtalo de nuevo.");
  }
  return response;
}

export function media(action: string, audio: File, options: Record<string, string | File> = {}) {
  const form = new FormData();
  form.set("action", action);
  form.set("audio", audio);
  Object.entries(options).forEach(([key, value]) => form.set(key, value));
  return request("media", form);
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export const textFile = (text: string) => new Blob([text], { type: "text/plain;charset=utf-8" });
export const basename = (name: string) => name.replace(/\.[^.]+$/, "");
