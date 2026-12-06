import { isGeminiKeyFormat } from "./gemini-key-format";
import type { Fields } from "./fields";

const base = "https://generativelanguage.googleapis.com";
type Schema = Record<string, unknown>;
type Part = { text?: string; thought?: boolean };
type GeminiResponse = { candidates?: { finishReason?: string; content?: { parts?: Part[] } }[] };

export class ProviderError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

export function apiKey(personal: string | null, allowLocal: boolean) {
  if (personal !== null) {
    if (!isGeminiKeyFormat(personal)) throw new ProviderError("Revisa la clave de Google AI Studio.", 400);
    return personal;
  }
  const key = allowLocal ? process.env.GEMINI_API_KEY?.trim() : undefined;
  if (!key) throw new ProviderError("Pega tu clave de Google AI Studio en el perfil de SIGNATURE.", 503);
  return key;
}

export async function geminiRequest(key: string, path: string, init: RequestInit, timeout = 120_000) {
  const headers = new Headers(init.headers);
  headers.set("x-goog-api-key", key);
  let response: Response;
  try {
    response = await fetch(base + path, {
      ...init, headers, redirect: "error",
      signal: AbortSignal.timeout(timeout),
    });
  } catch (error) {
    throw new ProviderError(error instanceof Error && error.name === "TimeoutError" ?
      "Gemini agotó el tiempo de espera. Reintenta." : "No se pudo conectar con Gemini. Revisa tu conexión.");
  }
  if (!response.ok) {
    if (response.status === 429) throw new ProviderError("Gemini agotó su cuota o límite de solicitudes.", 429);
    const body = response.status === 400 ? await response.json().catch(() => null) : null;
    const invalidKey = Array.isArray(body?.error?.details) &&
      body.error.details.some((detail: { reason?: string } | null) => detail?.reason === "API_KEY_INVALID");
    if ([401, 403].includes(response.status) || invalidKey) {
      throw new ProviderError("Gemini rechazó la clave o el acceso al modelo.", 403);
    }
    throw new ProviderError("Gemini rechazó la solicitud (HTTP " + response.status + "). Revisa el modelo configurado.");
  }
  return response;
}

async function generate(key: string, model: string, parts: unknown[], generationConfig: Schema) {
  if (!/^[a-z0-9.-]+$/i.test(model)) throw new ProviderError("Nombre de modelo inválido.");
  const response = await geminiRequest(key, "/v1beta/models/" + model + ":generateContent", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts }], generationConfig }),
  });
  const answer: GeminiResponse | null = await response.json().catch(() => null);
  const result = answer?.candidates?.[0];
  if (!result?.content?.parts?.length || result.finishReason !== "STOP") {
    throw new ProviderError("Gemini no devolvió un resultado completo. Revisa el contenido o reintenta.");
  }
  return result.content.parts;
}

async function structured(key: string, model: string, parts: unknown[], schema: Schema): Promise<unknown> {
  const answer = await generate(key, model, parts, { responseMimeType: "application/json", responseSchema: schema });
  try {
    return JSON.parse(answer.filter(part => !part.thought).map(part => part.text ?? "").join(""));
  } catch {
    throw new ProviderError("Gemini devolvió JSON inválido.");
  }
}

function stringFields(value: unknown, labels: Fields, maxLength: number): Fields {
  if (!value || typeof value !== "object") throw new ProviderError("Resultado estructurado inválido.");
  const fields = value as Record<string, unknown>;
  return Object.fromEntries(Object.keys(labels).map(key => {
    const field = fields[key];
    if (typeof field !== "string" || field.length > maxLength) throw new ProviderError("Campo inválido: " + key);
    return [key, field];
  }));
}

export async function structuredFields(key: string, model: string, parts: unknown[], labels: Fields, maxLength = 12000) {
  const fields = await structured(key, model, parts, {
    type: "OBJECT", properties: Object.fromEntries(Object.keys(labels).map(key => [key, { type: "STRING" }])),
    required: Object.keys(labels),
  });
  return stringFields(fields, labels, maxLength);
}

export function generateFields(key: string, prompt: string, labels: Fields) {
  return structuredFields(key, process.env.GEMINI_TEXT_MODEL || "gemini-3.8-flash", [{ text: prompt }], labels);
}
