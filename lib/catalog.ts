export const catalogKey = "signature-index-v1";
export const entryStatuses = ["Beat", "Borrador", "Publicado"];
export const blankEntry = { title: "", genre: "", status: "Beat", url: "" };
export type CatalogEntry = typeof blankEntry & { id: string };

export function isEntry(value: unknown): value is CatalogEntry {
  if (!value || typeof value !== "object") return false;
  const { id, title, genre, status, url } = value as Partial<CatalogEntry>;
  return [id, title, genre, status, url].every(field => typeof field === "string" && field.length <= 2000)
    && Boolean(id) && Boolean(title?.trim()) && entryStatuses.includes(status ?? "");
}

export function readCatalog(raw: string, message: string) {
  let value: unknown;
  try { value = JSON.parse(raw); }
  catch { throw new Error(message); }
  if (!Array.isArray(value) || !value.every(isEntry) || new Set(value.map(entry => entry.id)).size !== value.length) {
    throw new Error(message);
  }
  return value.map(({ id, title, genre, status, url }) => ({ id, title, genre, status, url }));
}

export function storedCatalog() {
  return readCatalog(localStorage.getItem(catalogKey) ?? "[]", "El catálogo guardado contiene datos inválidos. Se conservó en el navegador.");
}

export async function updateCatalog(change: (entries: CatalogEntry[]) => CatalogEntry[]) {
  function write() {
    const entries = change(storedCatalog());
    localStorage.setItem(catalogKey, JSON.stringify(entries));
    return entries;
  }
  return navigator.locks ? await navigator.locks.request(catalogKey, write) : write();
}

export function sameEntry(a: CatalogEntry, b: CatalogEntry) {
  return a.id === b.id && a.title === b.title && a.genre === b.genre && a.status === b.status && a.url === b.url;
}
