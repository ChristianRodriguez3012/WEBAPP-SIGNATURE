import { transcriptionLabels } from "./fields";
import { geminiRequest, ProviderError, structuredFields } from "./gemini";

const google = "https://generativelanguage.googleapis.com";

export async function transcribe(file: File, mime: string) {
  const upload = await geminiRequest("/upload/v1beta/files", {
    method: "POST",
    headers: {
      "X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(file.size), "X-Goog-Upload-Header-Content-Type": mime,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { displayName: "SIGNATURE transcription" } }),
  });
  let location: URL;
  try {
    location = new URL(upload.headers.get("x-goog-upload-url") ?? "/", google);
  } catch {
    throw new ProviderError("Gemini no devolvió una URL de carga válida.");
  }
  if (location.origin !== google || !location.pathname.startsWith("/upload/")) {
    throw new ProviderError("Gemini no devolvió una URL de carga válida.");
  }

  const uploaded = await geminiRequest(location.pathname + location.search, {
    method: "POST", headers: {
      "Content-Type": mime, "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize",
    }, body: file,
  });
  const body = await uploaded.json().catch(() => null);
  const remote = body?.file;
  if (typeof remote?.name !== "string" || !/^files\/[a-z0-9-]+$/i.test(remote.name)) {
    throw new ProviderError("Gemini no devolvió el identificador del archivo.");
  }
  const path = "/v1beta/" + remote.name;
  let pending = false;
  let values;
  try {
    let info = remote;
    for (let attempt = 0; info?.state === "PROCESSING" && attempt < 10; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 1500));
      const status = await geminiRequest(path, { method: "GET" }, 5000);
      info = await status.json().catch(() => null);
    }
    if (info?.state !== "ACTIVE" || typeof info.uri !== "string" || !info.uri.startsWith(google + "/")) {
      throw new ProviderError("Gemini no pudo preparar el audio. Reintenta.");
    }
    values = await structuredFields(process.env.GEMINI_TRANSCRIPTION_MODEL || "gemini-3.8-flash", [
      { fileData: { mimeType: mime, fileUri: info.uri } },
      { text: "Transcribe solo palabras audibles. Usa LRC [mm:ss.xx] con marcas aproximadas. No inventes letra ni voces. Indica silencio, voz ausente, idioma incierto o baja confianza en notes. Si no hay letra, devuelve lyrics y lrc vacíos. Sin afirmaciones sobre roles vocales." },
    ], transcriptionLabels);
  } finally {
    try {
      await geminiRequest(path, { method: "DELETE" }, 5000);
    } catch {
      pending = true;
    }
  }
  const cleanup = "Gemini no confirmó el borrado del archivo. El proveedor gestiona su caducidad.";
  return { values, notice: [
    values.lyrics.trim() ? "" : "Gemini no detectó letra. Se conservó cualquier letra o sincronización previa.",
    pending ? cleanup : "",
  ].filter(Boolean).join(" ") };
}
