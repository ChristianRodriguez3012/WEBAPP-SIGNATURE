import { GoogleGenAI } from "@google/genai";
import { apiKey, ProviderError } from "./gemini";

export async function generateCover(prompt: string, aspect: string) {
  const ai = new GoogleGenAI({ apiKey: apiKey() });
  try {
    const interaction = await ai.interactions.create({
      model: process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-2.1",
      input: "Crea una portada musical original, sin logos falsos ni reproducciones de portadas oficiales. Dirección visual: " + prompt,
      response_format: [{ type: "image", aspect_ratio: aspect === "16:9" ? "16:9" : "1:1" }],
      store: false,
    }, { timeout: 120_000, maxRetries: 0 });
    const image = interaction.output_image;
    if (!image?.data || !image.mime_type || !/^image\/(png|jpeg)$/.test(image.mime_type) || image.data.length > 16 * 1024 * 1024) {
      throw new ProviderError("Gemini no devolvió una imagen PNG/JPG dentro del límite.");
    }
    return new Response(Buffer.from(image.data, "base64"), { headers: { "Content-Type": image.mime_type } });
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    const failure = error as { status?: number; name?: string };
    if (failure.status === 429) throw new ProviderError("Gemini agotó su cuota o límite de solicitudes.", 429);
    if (failure.status === 403 || failure.status === 401) throw new ProviderError("Gemini rechazó la clave o el acceso al modelo.", 403);
    if (failure.name?.includes("Timeout")) throw new ProviderError("Gemini agotó el tiempo de espera. Reintenta.");
    throw new ProviderError("Falló la generación de portada. Revisa la conexión y el modelo de imagen configurado.");
  }
}
