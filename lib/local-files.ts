import Busboy from "busboy";
import { createReadStream, createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { isSameOrigin } from "./request-origin";

export function isLocalHost(request: Request) {
  const host = request.headers.get("host") ?? "";
  return process.env.SIGNATURE_LOCAL_MEDIA === "1" && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
}

export function isLocalRequest(request: Request) {
  return isLocalHost(request) && isSameOrigin(request);
}

export type LocalUpload = { field: string; name: string; path: string; size: number };

export async function readMultipart(request: Request, folder: string, sizes: Record<string, number>, fileCount: number, total: number) {
  const length = Number(request.headers.get("content-length"));
  if (!request.body || !Number.isSafeInteger(length) || length < 1 || length > total + 262144) {
    throw new Error("La solicitud es demasiado grande o no contiene archivos.");
  }
  const parser = Busboy({
    headers: { "content-type": request.headers.get("content-type") ?? "" },
    limits: { files: fileCount, fields: 10, fieldSize: 32768, parts: fileCount + 11 },
    defParamCharset: "utf8",
  });
  const files: LocalUpload[] = [];
  const fields = new Map<string, string>();
  const writes: Promise<void>[] = [];
  const controller = new AbortController();
  const signal = AbortSignal.any([request.signal, controller.signal]);
  let uploaded = 0;
  parser.on("field", (name, value, info) => {
    if (info.valueTruncated || fields.has(name)) parser.destroy(new Error("Los datos del formulario son inválidos o demasiado largos."));
    else fields.set(name, value);
  });
  for (const event of ["filesLimit", "fieldsLimit", "partsLimit"]) {
    parser.on(event, () => parser.destroy(new Error("Demasiados archivos o campos.")));
  }
  parser.on("file", (field, stream, { filename }) => {
    const upload = { field, name: filename ?? "", path: join(folder, "upload-" + files.length), size: 0 };
    files.push(upload);
    const limit = Object.hasOwn(sizes, field) ? sizes[field] : 0;
    const counter = new Transform({
      transform(chunk, _encoding, done) {
        upload.size += chunk.length;
        uploaded += chunk.length;
        if (upload.size > limit || uploaded > total) done(new Error("Los archivos superan el límite permitido."));
        else done(null, chunk);
      },
    });
    writes.push(pipeline(stream, counter, createWriteStream(upload.path), { signal }).catch(error => {
      controller.abort();
      parser.destroy(error);
    }));
  });
  try {
    await pipeline(Readable.fromWeb(request.body as NodeReadableStream<Uint8Array>), parser, { signal });
    await Promise.all(writes);
    if (signal.aborted) throw new Error("Se interrumpió la transferencia de archivos.");
  } catch {
    controller.abort();
    await Promise.all(writes);
    throw new Error("La transferencia falló. Revisa el tamaño de los archivos y el espacio disponible.");
  }
  return { fields, files };
}

export async function removeTemp(folder: string) {
  await rm(folder, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }).catch(() => {
    console.warn("SIGNATURE no pudo eliminar un directorio temporal.");
  });
}

export function localDownload(path: string, folder: string, headers: HeadersInit) {
  const stream = createReadStream(path);
  stream.once("close", () => { void removeTemp(folder); });
  return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { headers });
}
