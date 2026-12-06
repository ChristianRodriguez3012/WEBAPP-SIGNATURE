import { lyricLanguages } from "../../../lib/lyrics";
import { generateCover } from "../../../lib/gemini-image";
import { generateFields, ProviderError, apiKey } from "../../../lib/gemini";
import { extractName, metadataLabels, sleeveLabels, youtubeLabels } from "../../../lib/fields";
import { getLimits, MiB } from "../../../lib/limits";
import { transcribe } from "../../../lib/transcription";
import { transcriptionMime } from "../../../lib/transcription-input";
import { isLocalHost } from "../../../lib/local-files";
import { isSameOrigin } from "../../../lib/request-origin";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return Response.json({ error: "Abre SIGNATURE para usar Gemini desde la aplicación." }, { status: 403 });
  try {
    const limits = getLimits();
    const multipart = request.headers.get("content-type")?.startsWith("multipart/form-data");
    const max = multipart ? limits.transcription * MiB + 65536 : 65536;
    const length = Number(request.headers.get("content-length"));
    if (!Number.isSafeInteger(length) || length <= 0 || length > max) return Response.json({ error: "Solicitud vacía o demasiado grande." }, { status: 413 });
    const key = apiKey(request.headers.get("x-signature-gemini-key"), isLocalHost(request));
    if (multipart) {
      const form = await request.formData();
      const audio = form.get("audio");
      if (form.get("consent") !== "yes" || !(audio instanceof File) || !audio.size ||
          audio.size > limits.transcription * MiB || !/\.(wav|mp3)$/i.test(audio.name)) {
        return Response.json({ error: "Se requiere un WAV/MP3 dentro del límite y autorización para enviarlo a Gemini." }, { status: 400 });
      }
      const mime = await transcriptionMime(audio, limits.duration);
      const selected = form.get("language");
      const language = typeof selected === "string" && Object.hasOwn(lyricLanguages, selected) ? selected as keyof typeof lyricLanguages : "auto";
      const precision = form.get("precision") === "line" ? "line" : "word";
      return Response.json(await transcribe(key, audio, mime, language, precision));
    }

    const { action, text, aspect } = await request.json();
    if (typeof text !== "string" || !text.trim() || text.length > 12000) {
      return Response.json({ error: "Introduce un texto válido de hasta 12 000 caracteres." }, { status: 400 });
    }
    if (action === "image") return await generateCover(key, text, aspect);
    const options = {
      youtube: [youtubeLabels, "Escribe metadatos de YouTube, tags separados por comas y hashtags. No agregues artistas, BPM, tonalidades, años ni términos de licencia sin evidencia."],
      sleeve: [sleeveLabels, "Propón una dirección de arte original, género y atmósfera. Marca inferencias cuando corresponda. Cuando el brief pide un retrato híbrido, describe un personaje original con rasgos estilizados inspirados en las referencias. Evita retratos literales, logotipos y portadas copiadas."],
      reviewBeat: [metadataLabels, "Revisa ortografía, espaciado y formato de los campos de un beat. Conserva nombres propios, marcas, valores y referencias. Si no hay información deja vacío. No inventes datos ni conviertas una edición de estilo en una verificación factual."],
      deal: [{ beat: "Beat", kind: "Tipo", buyer: "Comprador", price: "Precio", currency: "Moneda" }, "Sugiere correcciones de presentación únicamente. Respeta nombres propios, importe exacto, moneda y tipo de licencia. Devuelve campos editables. No redactes términos ni cambies el significado."],
      filename: [metadataLabels, "Interpreta el nombre de archivo. Extrae exclusivamente datos explícitos. Deja vacío lo ambiguo. No inventes BPM, tonalidad, artista ni año."],
    } as const;
    if (typeof action !== "string" || !Object.hasOwn(options, action)) return Response.json({ error: "Acción inválida." }, { status: 400 });
    const [labels, guidance] = options[action as keyof typeof options];
    const result = await generateFields(key, guidance + "\nDatos del usuario: " + JSON.stringify(text), labels);
    if (action === "reviewBeat") {
      const input = JSON.parse(text);
      result.bpm = typeof input?.bpm === "string" ? input.bpm : "";
      result.key = typeof input?.key === "string" ? input.key : "";
    }
    if (action === "filename") {
      const explicit = extractName(text);
      result.bpm = explicit.bpm;
      result.key = explicit.key;
      if (result.artist && !text.toLocaleLowerCase().includes(result.artist.toLocaleLowerCase())) result.artist = "";
    }
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error instanceof ProviderError ? error.message : "No se pudo procesar la solicitud de IA." },
      { status: error instanceof ProviderError ? error.status : 400 });
  }
}
