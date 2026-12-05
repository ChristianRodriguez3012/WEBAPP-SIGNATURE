"use client";

import { useEffect, useState } from "react";
import { download } from "../lib/client-media";
import { blankEntry, catalogKey, entryStatuses, isEntry, readCatalog, sameEntry, storedCatalog, updateCatalog, type CatalogEntry } from "../lib/catalog";
import { MiB, type defaults } from "../lib/limits";
import type { Fields } from "../lib/fields";
import { Field, Panel, Status, useJob } from "./common";

export function IndexTool({ imported }: { imported: Fields }) {
  const [entries, setEntries] = useState<CatalogEntry[]>([]);
  const [draft, setDraft] = useState(blankEntry);
  const [editing, setEditing] = useState<CatalogEntry>();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState("recent");
  const [storageError, setStorageError] = useState("");
  const job = useJob();
  useEffect(() => {
    function refresh() {
      try {
        setEntries(storedCatalog());
        setStorageError("");
      } catch (error) {
        setStorageError(error instanceof Error ? error.message : "El almacenamiento local no está disponible.");
      }
    }
    function onStorage(event: StorageEvent) {
      if (event.key === catalogKey || event.key === null) refresh();
    }
    refresh();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  async function submit() {
    const entry = { ...draft, title: draft.title.trim(), id: editing?.id ?? crypto.randomUUID() };
    if (!isEntry(entry)) throw new Error("Completa el título y usa campos de hasta 2000 caracteres.");
    if (entry.url && !/^https:\/\/(www\.)?(youtube\.com\/|youtu\.be\/)/i.test(entry.url)) {
      throw new Error("Introduce un enlace HTTPS de YouTube o déjalo vacío.");
    }
    const saved = await updateCatalog(current => {
      if (!editing) return [entry, ...current];
      const original = current.find(item => item.id === editing.id);
      if (!original || !sameEntry(original, editing)) {
        throw new Error("El registro cambió en otra pestaña. Copia tus cambios y vuelve a abrirlo antes de guardar.");
      }
      return current.map(item => item.id === editing.id ? entry : item);
    });
    setEntries(saved);
    setDraft(blankEntry);
    setEditing(undefined);
  }
  const filtered = entries.filter(entry => (!filter || entry.status === filter) &&
    (entry.title + " " + entry.genre).toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  if (sort !== "recent") filtered.sort((a, b) => (sort === "az" ? 1 : -1) * a.title.localeCompare(b.title, "es"));
  return <div className="columns">
    <Panel title={editing ? "Editar registro" : "Nuevo registro"}>
      {Object.entries({ title: "Título", genre: "Género", url: "URL de YouTube" }).map(([key, label]) =>
        <Field key={key} label={label}><input value={draft[key as keyof typeof blankEntry]} onChange={event => setDraft({ ...draft, [key]: event.target.value })} /></Field>)}
      <Field label="Estado"><select value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value })}>
        {entryStatuses.map(status => <option key={status}>{status}</option>)}</select></Field>
      <div className="actions">
        <button className="primary" disabled={job.busy} onClick={() => job.run("Guardando…", submit)}>Guardar registro</button>
        <button disabled={!imported.title} onClick={() => setDraft({ ...draft, title: imported.title, genre: imported.genre })}>Importar de DROPKIT</button>
        {editing && <button onClick={() => { setDraft(blankEntry); setEditing(undefined); }}>Cancelar edición</button>}
      </div>
      <Status {...job} />
      {storageError && <p className="error" role="alert">{storageError}</p>}
    </Panel>
    <Panel title="Colección local">
      <div className="row">
        <Field label="Buscar"><input value={search} onChange={event => setSearch(event.target.value)} /></Field>
        <Field label="Filtrar"><select value={filter} onChange={event => setFilter(event.target.value)}><option value="">Todos</option>
          {entryStatuses.map(status => <option key={status}>{status}</option>)}</select></Field>
        <Field label="Orden"><select value={sort} onChange={event => setSort(event.target.value)}><option value="recent">Recientes</option>
          <option value="az">A–Z</option><option value="za">Z–A</option></select></Field>
      </div>
      {filtered.length ? <ul className="records">{filtered.map(entry => <li key={entry.id}>
        <div><strong>{entry.title}</strong><small>{[entry.genre, entry.status].filter(Boolean).join(" · ")}</small></div>
        <button onClick={() => { setEditing(entry); setDraft(entry); }}>Editar</button>
      </li>)}</ul> : <p>{entries.length ? "No hay resultados para estos filtros." : "Aún no hay registros."}</p>}
      <button onClick={() => download(new Blob([JSON.stringify(entries)], { type: "application/json" }), "signature-index.json")}>Exportar JSON</button>
      <Field label="Importar JSON al catálogo"><input type="file" accept=".json" disabled={job.busy} onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void job.run("Importando…", async () => {
          if (file.size > MiB) throw new Error("El JSON supera 1 MiB.");
          const incoming = readCatalog(await file.text(), "El JSON no contiene un catálogo válido de SIGNATURE.");
          let added = 0;
          const saved = await updateCatalog(current => {
            const ids = new Set(current.map(entry => entry.id));
            const additions = incoming.filter(entry => !ids.has(entry.id));
            added = additions.length;
            return [...additions, ...current];
          });
          setEntries(saved);
          return "Registros importados: " + added + ". Registros ya existentes: " + (incoming.length - added) + ".";
        });
      }} /></Field>
      <p>Guardado en este navegador. Las publicaciones se registran manualmente.</p>
    </Panel>
  </div>;
}

const dealLabels = { beat: "Beat", kind: "Tipo de licencia", price: "Precio", currency: "Moneda", buyer: "Comprador" };
const initialDeal = { beat: "", kind: "", price: "", currency: "USD", buyer: "", terms: "", summary: "", credits: "" };

export function Dealpack({ limits, imported }: { limits: typeof defaults; imported: Fields }) {
  const [fields, setFields] = useState<Fields>(initialDeal);
  const [files, setFiles] = useState<File[]>([]);
  const [summaryBasis, setSummaryBasis] = useState("");
  const job = useJob();
  const set = (key: string, value: string) => setFields(previous => ({ ...previous, [key]: value }));
  function summary() {
    return Object.entries(dealLabels).map(([key, label]) => label + ": " + fields[key]).join("\n") +
      "\nArchivos: " + (files.map(file => file.name).join(", ") || "Ninguno");
  }
  const currentSummary = summary();
  const summaryNeedsReview = Boolean(fields.summary && summaryBasis !== currentSummary);

  function create(zip: boolean) {
    return job.run(zip ? "Empaquetando ZIP…" : "Generando PDF…", async () => {
      if (Object.keys(dealLabels).some(key => !fields[key].trim()) || !fields.terms.trim()) throw new Error("Completa los datos y añade tus términos.");
      if (!Number.isFinite(Number(fields.price)) || Number(fields.price) < 0) throw new Error("Introduce un precio válido.");
      if (summaryNeedsReview) throw new Error("Confirma o actualiza el resumen con los cambios antes de exportar.");
      if (zip && !files.length) throw new Error("Agrega al menos un archivo al paquete.");
      if (files.reduce((size, file) => size + file.size, 0) > limits.pack * MiB) throw new Error("Los archivos superan el límite combinado.");
      const { licensePdf, licenseZip } = await import("../lib/dealpack");
      const pdf = await licensePdf({ ...fields, summary: fields.summary || currentSummary });
      const result = zip ? await licenseZip(pdf, files, fields.credits) : pdf;
      download(new Blob([result], { type: zip ? "application/zip" : "application/pdf" }), "dealpack-borrador." + (zip ? "zip" : "pdf"));
    }, "Archivo preparado para descargar.");
  }
  return <div className="columns">
    <Panel title="Datos de la licencia">
      <button disabled={!imported.title} onClick={() => set("beat", imported.title)}>Usar beat de DROPKIT</button>
      <div className="row">{Object.entries(dealLabels).map(([key, label]) =>
        <Field label={label} key={key}><input maxLength={250} type={key === "price" ? "number" : "text"} value={fields[key]} onChange={event => set(key, event.target.value)} /></Field>)}</div>
      <Field label="Términos proporcionados por ti"><textarea rows={7} maxLength={12000} value={fields.terms} onChange={event => set("terms", event.target.value)} /></Field>
      <Field label="Créditos"><textarea rows={3} maxLength={5000} value={fields.credits} onChange={event => set("credits", event.target.value)} /></Field>
    </Panel>
    <Panel title="Paquete y resumen">
      <Field label="Añadir MP3, WAV, stems, portada o créditos"><input type="file" multiple accept=".mp3,.wav,.zip,.png,.jpg,.jpeg,.txt" onChange={event => {
        const next = [...Array.from(event.target.files ?? [])];
        event.target.value = "";
        if (next.length) void job.run("Validando archivos…", () => {
          const combined = [...files, ...next].filter((file, index, all) => all.findIndex(other =>
            file.name === other.name && file.size === other.size && file.lastModified === other.lastModified) === index);
          if (combined.length > 30 || combined.reduce((size, file) => size + file.size, 0) > limits.pack * MiB ||
              combined.some(file => !file.size || !/\.(mp3|wav|zip|png|jpe?g|txt)$/i.test(file.name))) {
            throw new Error("Usa hasta 30 archivos admitidos y " + limits.pack + " MiB en conjunto.");
          }
          setFiles(combined);
        });
      }} /></Field>
      <p>Hasta {limits.pack} MiB en conjunto.</p>
      {files.length > 0 && <ul className="records">{files.map((file, index) => <li key={index}>{file.name}
        <button onClick={() => setFiles(files.filter((_, item) => item !== index))}>Quitar del paquete</button></li>)}</ul>}
      <Field label="Resumen editable"><textarea rows={6} maxLength={12000} value={fields.summary || currentSummary} onChange={event => {
        if (!fields.summary) setSummaryBasis(currentSummary);
        set("summary", event.target.value);
      }} /></Field>
      {summaryNeedsReview && <p className="error">Los datos o archivos cambiaron después de editar el resumen.</p>}
      <div className="actions">
        {fields.summary && <button onClick={() => set("summary", "")}>Actualizar resumen con estos datos</button>}
        {summaryNeedsReview && <button onClick={() => setSummaryBasis(currentSummary)}>Confirmar el resumen editado</button>}
      </div>
      <p>El PDF se genera como borrador sin firma, con los términos que ingreses.</p>
      <div className="actions">
        <button disabled={job.busy} onClick={() => create(false)}>Descargar PDF</button>
        <button className="primary" disabled={job.busy} onClick={() => create(true)}>Descargar ZIP de licencia</button>
      </div>
      <Status {...job} />
    </Panel>
  </div>;
}
