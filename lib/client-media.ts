import { MiB } from "./limits";

export function fileCheck(file: File, pattern: RegExp, limit: number) {
  if (!pattern.test(file.name)) throw new Error("Formato incompatible: " + file.name);
  if (!file.size || file.size > limit * MiB) throw new Error("Archivo vacío o superior a " + limit + " MiB.");
}

function browserDuration(file: File): Promise<number> {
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

export async function durationOf(file: File) {
  try { return await browserDuration(file); }
  catch (error) {
    if (!/\.wav$/i.test(file.name)) throw error;
    const header = new DataView(await file.slice(0, 262144).arrayBuffer());
    if (header.byteLength < 44 || header.getUint32(0) !== 0x52494646 || header.getUint32(8) !== 0x57415645) throw error;
    let byteRate = 0;
    for (let offset = 12; offset + 8 <= header.byteLength;) {
      const chunk = header.getUint32(offset);
      const length = header.getUint32(offset + 4, true);
      if (chunk === 0x666d7420 && length >= 16 && offset + 24 <= header.byteLength) {
        const format = header.getUint16(offset + 8, true);
        if (format === 1 || format === 3 || format === 0xfffe) byteRate = header.getUint32(offset + 16, true);
      }
      if (chunk === 0x64617461) {
        if (!byteRate || !length || offset + 8 + length > file.size) throw error;
        return length / byteRate;
      }
      offset += 8 + length + (length % 2);
    }
    throw error;
  }
}

// Keep the credential in this tab's memory. Send it only to the Gemini route.
let personalGeminiKey = "";
export function setPersonalGeminiKey(key: string) { personalGeminiKey = key; }

export async function request(path: "ai" | "media" | "pack" | "takenote", payload: FormData | object) {
  let response: Response;
  const headers = new Headers(payload instanceof FormData ? undefined : { "Content-Type": "application/json" });
  if (path === "ai" && personalGeminiKey) headers.set("x-signature-gemini-key", personalGeminiKey);
  try {
    response = await fetch("/api/" + path, {
      method: "POST", headers, body: payload instanceof FormData ? payload : JSON.stringify(payload),
    });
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
