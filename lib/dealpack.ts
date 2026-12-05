import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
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
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(.09, .09, .15);
  const muted = rgb(.30, .29, .38);
  const white = rgb(1, 1, 1);
  const accent = rgb(.77, .70, .98);
  let page = pdf.addPage([595, 842]);
  let y = 620;
  function header(continued: boolean) {
    const band = continued ? 68 : 174;
    page.drawRectangle({ x: 0, y: 842 - band, width: 595, height: band, color: ink });
    page.drawText("SIGNATURE / DEALPACK", { x: 46, y: 806, size: 11, font: bold, color: accent });
    if (continued) return;
    page.drawText("Licencia de beat", { x: 46, y: 758, size: 33, font: bold, color: white });
    page.drawText("BORRADOR SIN FIRMA", { x: 46, y: 714, size: 10, font: bold, color: accent });
  }
  function nextPage() {
    page = pdf.addPage([595, 842]);
    header(true);
    y = 742;
  }
  function section(title: string, copy: string) {
    if (y < 100) nextPage();
    page.drawText(title, { x: 46, y, size: 13, font: bold, color: ink });
    y -= 12;
    page.drawLine({ start: { x: 46, y }, end: { x: 549, y }, color: accent, thickness: .7 });
    y -= 23;
    for (const line of wrap(copy, font, 500)) {
      if (y < 62) nextPage();
      page.drawText(line, { x: 46, y, size: 11, font, color: ink });
      y -= 17;
    }
    y -= 19;
  }
  try {
    header(false);
    section("Ficha de licencia", fields.summary);
    section("Términos aportados por el productor", fields.terms);
  } catch {
    throw new Error("El PDF admite caracteres latinos. Reemplaza emojis o caracteres incompatibles y reintenta.");
  }
  const pages = pdf.getPages();
  for (const [index, sheet] of pages.entries()) {
    sheet.drawText("SIGNATURE · Paquete de licencia", { x: 46, y: 30, size: 9, font, color: muted });
    sheet.drawText(`${index + 1} / ${pages.length}`, { x: 512, y: 30, size: 9, font, color: muted });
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
