import type { Fields } from "./fields";

const base = "https://generativelanguage.googleapis.com";
type Schema = Record<string, unknown>;
type Part = { text?: string; inlineData?: { mimeType: string; data: string } };
type GeminiResponse = { candidates?: { finishReason?: string; content?: { parts?: Part[] } }[] };

export class ProviderError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

export function apiKey() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new ProviderError("Configura GEMINI_API_KEY en .env.local y reinicia SIGNATURE. Puedes seguir en modo manual.", 503);
  return key;
}

export async function geminiRequest(path: string, init: RequestInit) {
  const key = apiKey();
  let response: Response;
  try {
    response = await fetch(base + path, {
      ...init, headers: { ...init.headers, "x-goog-api-key": key },
      signal: AbortSignal.timeout(120_000),
    });
  } catch (error) {
    throw new ProviderError(error instanceof Error && error.name === "TimeoutError" ?
      "Gemini agotó el tiempo de espera. Reintenta." : "No se pudo conectar con Gemini. Revisa tu conexión.");
  }
  if (!response.ok) {
    if (response.status === 429) throw new ProviderError("Gemini agotó su cuota o límite de solicitudes.", 429);
    if ([401, 403].includes(response.status)) throw new ProviderError("Gemini rechazó la clave o el acceso al modelo.", 403);
    throw new ProviderError("Gemini rechazó la solicitud (HTTP " + response.status + "). Revisa el modelo configurado.");
  }
  return response;
}

export async function generate(model: string, parts: unknown[], generationConfig: Schema) {
  if (!/^[a-z0-9.-]+$/i.test(model)) throw new ProviderError("Nombre de modelo inválido.");
  const response = await geminiRequest("/v1beta/models/" + model + ":generateContent", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts }], generationConfig }),
  });
  const answer: GeminiResponse = await response.json();
  const result = answer.candidates?.[0];
  if (!result?.content?.parts?.length || result.finishReason !== "STOP") {
    throw new ProviderError("Gemini no devolvió un resultado completo. Revisa el contenido o reintenta.");
  }
  return result.content.parts;
}

export async function structured(model: string, parts: unknown[], schema: Schema): Promise<unknown> {
  const answer = await generate(model, parts, { responseMimeType: "application/json", responseSchema: schema });
  try {
    return JSON.parse(answer.map(part => part.text ?? "").join(""));
  } catch {
    throw new ProviderError("Gemini devolvió JSON inválido.");
  }
}

export function stringFields(value: unknown, labels: Fields): Fields {
  if (!value || typeof value !== "object") throw new ProviderError("Resultado estructurado inválido.");
  const fields = value as Record<string, unknown>;
  return Object.fromEntries(Object.keys(labels).map(key => {
    const field = fields[key];
    if (typeof field !== "string" || field.length > 12000) throw new ProviderError("Campo inválido: " + key);
    return [key, field];
  }));
}

export async function generateFields(prompt: string, labels: Fields) {
  const fields = await structured(process.env.GEMINI_TEXT_MODEL || "gemini-3.8-flash", [{ text: prompt }], {
    type: "OBJECT", properties: Object.fromEntries(Object.keys(labels).map(key => [key, { type: "STRING" }])),
    required: Object.keys(labels),
  });
  return stringFields(fields, labels);
}
