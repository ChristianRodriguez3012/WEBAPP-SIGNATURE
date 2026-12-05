import { PDFDocument, StandardFonts, type PDFFont } from "pdf-lib";
import { strToU8, zip } from "fflate";
import type { Fields } from "./fields";

function wrap(text: string, font: PDFFont, width: number) {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r\n?|\n/)) {
    let line = "";
    for (const character of paragraph) {
      if (font.widthOfTextAtSize(line + character, 11) > width) {
        lines.push(line.trimEnd());
        line = "";
      }
      line += character;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

export async function licensePdf(fields: Fields) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  let page = pdf.addPage();
  let y = 740;
  const text = ["LICENCIA DE BEAT · BORRADOR SIN FIRMA", "", fields.summary, "", "Términos aportados por el usuario", fields.terms].join("\n");
  let lines: string[];
  try { lines = wrap(text, font, 500); }
  catch { throw new Error("El PDF admite caracteres latinos. Reemplaza emojis o caracteres incompatibles y reintenta."); }
  for (const line of lines) {
    if (y < 55) { page = pdf.addPage(); y = 740; }
    page.drawText(line, { x: 46, y, size: 11, font });
    y -= 16;
  }
  return Uint8Array.from(await pdf.save());
}

export async function licenseZip(pdf: Uint8Array, files: File[], credits: string) {
  const entries: Record<string, Uint8Array> = Object.create(null);
  entries["licencia-borrador.pdf"] = pdf;
  if (credits.trim()) entries["creditos.txt"] = strToU8(credits);
  for (const [index, file] of files.entries()) {
    const safe = file.name.replace(/[^\p{L}\p{N}._ -]/gu, "_").replace(/^\.+/, "_").replace(/[. ]+$/, "") || "archivo";
    entries["archivos/" + String(index + 1).padStart(2, "0") + "-" + safe] = new Uint8Array(await file.arrayBuffer());
  }
  return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => zip(entries, { level: 0 }, (error, result) =>
    error ? reject(new Error("No se pudo crear el ZIP.")) : resolve(Uint8Array.from(result))));
}
