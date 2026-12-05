import { createWriteStream } from "node:fs";
import { mkdtemp, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { ZipFile } from "yazl";
import { MiB, getLimits } from "../../../lib/limits";
import { isLocalRequest, localDownload, readMultipart, removeTemp } from "../../../lib/local-files";

let busy = false;
const paths: Record<string, string> = { wav: "audio", mp3: "audio", zip: "stems", jpg: "portadas", jpeg: "portadas", png: "portadas", txt: "creditos" };

export async function POST(request: Request) {
  if (!isLocalRequest(request)) return Response.json({ error: "Los ZIP grandes se crean desde SIGNATURE en tu equipo." }, { status: 403 });
  if (busy) return Response.json({ error: "Ya se está preparando un ZIP. Espera a que termine." }, { status: 409 });
  busy = true;
  let folder: string | undefined;
  let streaming = false;
  try {
    const limit = getLimits().pack * MiB;
    folder = await mkdtemp(join(tmpdir(), "signature-pack-"));
    const { fields, files } = await readMultipart(request, folder, { document: 2 * MiB, attachment: limit }, 31, limit + 2 * MiB);
    const docs = files.filter(file => file.field === "document");
    const attachments = files.filter(file => file.field === "attachment");
    if (docs.length !== 1 || !docs[0].size || !attachments.length ||
      attachments.reduce((size, file) => size + file.size, 0) > limit) throw new Error("Selecciona el PDF y adjuntos dentro del límite.");
    const items = attachments.map((file, index) => {
      const ext = file.name.split(".").at(-1)?.toLowerCase() || "";
      if (!file.size || !Object.hasOwn(paths, ext)) throw new Error("Uno de los adjuntos tiene un formato incompatible.");
      const name = file.name.normalize("NFC").replace(/[^\p{L}\p{N}._ -]/gu, "_").replace(/[. ]+$/, "").slice(-160) || ("archivo." + ext);
      return { path: file.path, name: paths[ext] + "/" + String(index + 1).padStart(2, "0") + "-" + name };
    });
    const zip = new ZipFile();
    const output = join(folder, "dealpack.zip");
    const writing = pipeline(zip.outputStream, createWriteStream(output), { signal: request.signal });
    zip.addFile(docs[0].path, "licencia-borrador.pdf", { compress: false });
    const credits = fields.get("credits") || "";
    if (credits.trim()) zip.addBuffer(Buffer.from(credits), "creditos.txt");
    for (const item of items) zip.addFile(item.path, item.name, { compress: false });
    zip.end();
    await writing;
    const response = localDownload(output, folder, { "Content-Type": "application/zip", "Content-Length": String((await stat(/*turbopackIgnore: true*/ output)).size) });
    streaming = true;
    return response;
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "No se pudo crear el paquete." }, { status: 422 });
  } finally {
    if (folder && !streaming) await removeTemp(folder);
    busy = false;
  }
}
