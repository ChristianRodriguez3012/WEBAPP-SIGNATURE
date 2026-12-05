import { geminiRequest, ProviderError, structured, stringFields } from "./gemini";

export const transcriptionLabels = { lyrics: "Letra", lrc: "Marcas LRC", language: "Idioma", notes: "Observaciones" };

export async function transcribe(file: File) {
  const mime = file.name.toLowerCase().endsWith(".wav") ? "audio/wav" : "audio/mp3";
  const upload = await geminiRequest("/upload/v1beta/files", {
    method: "POST",
    headers: {
      "X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(file.size), "X-Goog-Upload-Header-Content-Type": mime,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { displayName: "SIGNATURE transcription" } }),
  });
  const location = new URL(upload.headers.get("x-goog-upload-url") ?? "/", "https://generativelanguage.googleapis.com");
  if (location.origin !== "https://generativelanguage.googleapis.com" || !location.pathname.startsWith("/upload/")) {
    throw new ProviderError("Gemini no devolvió una URL de carga válida.");
  }
  const uploaded = await geminiRequest(location.pathname + location.search, {
    method: "POST", headers: {
      "Content-Type": mime, "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize",
    }, body: file,
  });
  const { file: remote } = await uploaded.json();
  if (!/^files\/[a-z0-9-]+$/i.test(remote?.name ?? "")) throw new ProviderError("Archivo remoto inválido.");
  try {
    let info = remote;
    for (let attempt = 0; info.state === "PROCESSING" && attempt < 10; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 1500));
      info = await (await geminiRequest("/v1beta/" + remote.name, { method: "GET" })).json();
    }
    if (info.state !== "ACTIVE" || typeof info.uri !== "string" || !info.uri.startsWith("https://generativelanguage.googleapis.com/")) throw new ProviderError("El audio no está listo en Gemini. Reintenta.");
    const required = Object.keys(transcriptionLabels);
    const result = await structured(process.env.GEMINI_TRANSCRIPTION_MODEL || "gemini-3.8-flash", [
      { fileData: { mimeType: mime, fileUri: info.uri } },
      { text: "Transcribe solo palabras audibles. Usa LRC [mm:ss.xx] con marcas aproximadas. No inventes letra ni voces. Indica silencio, voz ausente, idioma incierto o baja confianza en notes. Si no hay letra, devuelve lyrics y lrc vacíos. Sin afirmaciones sobre roles vocales." },
    ], { type: "OBJECT", properties: Object.fromEntries(required.map(key => [key, { type: "STRING" }])), required });
    return stringFields(result, transcriptionLabels);
  } finally {
    await geminiRequest("/v1beta/" + remote.name, { method: "DELETE" }).catch(() => undefined);
  }
}
