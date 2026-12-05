import { generateCover } from "../../../lib/gemini-image";
import { generateFields, ProviderError, apiKey } from "../../../lib/gemini";
import { extractName, metadataLabels, sleeveLabels, youtubeLabels } from "../../../lib/fields";
import { getLimits, MiB } from "../../../lib/limits";
import { transcribe } from "../../../lib/transcription";
import { transcriptionMime } from "../../../lib/transcription-input";
import { isSameOrigin } from "../../../lib/request-origin";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return Response.json({ error: "Abre SIGNATURE para usar Gemini desde la aplicación." }, { status: 403 });
  try {
    const limits = getLimits();
    const multipart = request.headers.get("content-type")?.startsWith("multipart/form-data");
    const max = multipart ? limits.transcription * MiB + 65536 : 65536;
    const length = Number(request.headers.get("content-length"));
    if (!Number.isSafeInteger(length) || length <= 0 || length > max) return Response.json({ error: "Solicitud vacía o demasiado grande." }, { status: 413 });
    apiKey();
    if (multipart) {
      const form = await request.formData();
      const audio = form.get("audio");
      if (form.get("consent") !== "yes" || !(audio instanceof File) || !audio.size ||
          audio.size > limits.transcription * MiB || !/\.(wav|mp3)$/i.test(audio.name)) {
        return Response.json({ error: "Se requiere un WAV/MP3 dentro del límite y autorización para enviarlo a Gemini." }, { status: 400 });
      }
      const mime = await transcriptionMime(audio, limits.duration);
      return Response.json(await transcribe(audio, mime));
    }

    const { action, text, aspect } = await request.json();
    if (typeof text !== "string" || !text.trim() || text.length > 12000) {
      return Response.json({ error: "Introduce un texto válido de hasta 12 000 caracteres." }, { status: 400 });
    }
    if (action === "image") return await generateCover(text, aspect);
    const options = {
      youtube: [youtubeLabels, "Escribe metadatos de YouTube, tags separados por comas y hashtags. No agregues artistas, BPM, tonalidades, años ni términos de licencia sin evidencia."],
      sleeve: [sleeveLabels, "Propón una dirección de arte original, género y atmósfera. Marca inferencias cuando corresponda. Evita logos y la copia de artistas o portadas."],
      filename: [metadataLabels, "Interpreta el nombre de archivo. Extrae exclusivamente datos explícitos. Deja vacío lo ambiguo. No inventes BPM, tonalidad, artista ni año."],
    } as const;
    if (typeof action !== "string" || !Object.hasOwn(options, action)) return Response.json({ error: "Acción inválida." }, { status: 400 });
    const [labels, guidance] = options[action as keyof typeof options];
    const result = await generateFields(guidance + "\nDatos del usuario: " + JSON.stringify(text), labels);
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
