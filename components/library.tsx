"use client";

import { useEffect, useRef, useState } from "react";
import { Channel } from "./channel";
import { download, request } from "../lib/client-media";
import { Chips, GeminiSetup, Review } from "./studio-ui";
import { blankEntry, catalogKey, entryStatuses, isEntry, readCatalog, sameEntry, storedCatalog, updateCatalog, type CatalogEntry } from "../lib/catalog";
import { MiB, type defaults } from "../lib/limits";
import type { Fields } from "../lib/fields";
import { Field, Panel, Status, useJob } from "./common";

export function IndexTool({ imported, youtubeReady }: { imported: Fields; youtubeReady: boolean }) {
  const editor = useRef<HTMLDetailsElement>(null);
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
    if (editor.current) editor.current.open = false;
  }
  const filtered = entries.filter(entry => (!filter || entry.status === filter) &&
    (entry.title + " " + entry.genre).toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  if (sort !== "recent") filtered.sort((a, b) => (sort === "az" ? 1 : -1) * a.title.localeCompare(b.title, "es"));
  return <div className="stack">
    <Channel ready={youtubeReady} />
    <details className="panel disclosure">
      <summary>Catálogo local de beats y borradores</summary>
      <p>Organiza aquí temas que aún no has subido o quieres anotar. El canal conectado se muestra arriba.</p>
      {storageError && <p className="error" role="alert">{storageError}</p>}
      <div className="columns">
    <details className="panel disclosure" ref={editor}>
      <summary>{editing ? "Editar registro" : "Añadir un beat"}</summary>
      {Object.entries({ title: "Título", genre: "Género", url: "URL de YouTube" }).map(([key, label]) =>
        <Field key={key} label={label}><input value={draft[key as keyof typeof blankEntry]} onChange={event => setDraft({ ...draft, [key]: event.target.value })} /></Field>)}
      <Field label="Estado"><select value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value })}>
        {entryStatuses.map(status => <option key={status}>{status}</option>)}</select></Field>
      <div className="actions">
        <button className="primary" disabled={job.busy} onClick={() => job.run("Guardando…", submit)}>Guardar registro</button>
        <button disabled={!imported.title} onClick={() => setDraft({ ...draft, title: imported.title, genre: imported.genre })}>Importar de DROPKIT</button>
        {editing && <button onClick={() => { setDraft(blankEntry); setEditing(undefined); }}>Cancelar edición</button>}
      </div>
    </details>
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
        <button onClick={() => { setEditing(entry); setDraft(entry); if (editor.current) editor.current.open = true; }}>Editar</button>
      </li>)}</ul> : <p>{entries.length ? "No hay resultados para estos filtros." : "Aún no hay registros."}</p>}
      <details className="disclosure"><summary>Copia de seguridad del catálogo</summary>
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
      </details>
      <p>Guardado en este navegador. Las publicaciones se registran manualmente.</p>
    </Panel>
      </div>
      <Status {...job} />
    </details>
  </div>;
}

const dealLabels = { beat: "Beat", kind: "Tipo de licencia", price: "Precio", currency: "Moneda", buyer: "Comprador" };
const initialDeal = { beat: "", kind: "Licencia MP3", price: "", currency: "USD", buyer: "", terms: "", summary: "", credits: "" };
const tiers = [
  { name: "Licencia MP3", hint: "Para un paquete con MP3.", topics: ["Uso permitido", "Créditos y atribución", "Duración"] },
  { name: "Licencia WAV", hint: "Para una entrega en WAV.", topics: ["Formatos de entrega", "Uso permitido", "Créditos y atribución", "Duración"] },
  { name: "Licencia con stems", hint: "Para entregar pistas separadas.", topics: ["Archivos y pistas incluidos", "Uso permitido", "Distribución", "Créditos y atribución", "Duración"] },
  { name: "Licencia exclusiva", hint: "Para redactar tus propios términos de exclusividad.", topics: ["Alcance de la exclusividad", "Archivos incluidos", "Derechos reservados", "Créditos y atribución", "Duración"] },
];

type SaveZip = (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) =>
  Promise<{ createWritable(): Promise<WritableStream<Uint8Array>> }>;

export function Dealpack({ limits, imported, geminiReady, localMedia }: {
  limits: typeof defaults; imported: Fields; geminiReady: boolean; localMedia: boolean;
}) {
  const [fields, setFields] = useState<Fields>(initialDeal);
  const [files, setFiles] = useState<File[]>([]);
  const [summaryBasis, setSummaryBasis] = useState("");
  const [proposal, setProposal] = useState<Fields>();
  const [budget, setBudget] = useState(Math.min(150, limits.pack));
  const job = useJob();
  const set = (key: string, value: string) => setFields(previous => ({ ...previous, [key]: value }));
  const tier = tiers.find(item => item.name === fields.kind);
  const bytes = files.reduce((size, file) => size + file.size, 0);
  const currentSummary = Object.entries(dealLabels).map(([key, label]) => label + ": " + fields[key]).join("\n") +
    "\nArchivos: " + (files.map(file => file.name).join(", ") || "Ninguno");
  const summaryNeedsReview = Boolean(fields.summary && summaryBasis !== currentSummary);

  function validate(zip: boolean) {
    if (Object.keys(dealLabels).some(key => !fields[key].trim()) || !fields.terms.trim()) throw new Error("Completa la ficha y añade tus términos.");
    if (!Number.isFinite(Number(fields.price)) || Number(fields.price) < 0) throw new Error("Introduce un precio válido.");
    if (summaryNeedsReview) throw new Error("Confirma o actualiza el resumen antes de exportar.");
    if (zip && (!files.length || bytes > budget * MiB)) throw new Error("Agrega archivos dentro del límite seleccionado.");
  }

  function create(zip: boolean) {
    return job.run(zip ? "Preparando ZIP y copiando adjuntos… Esto puede tardar." : "Diseñando PDF…", async () => {
      validate(zip);
      const large = zip && bytes > 128 * MiB;
      let handle: Awaited<ReturnType<SaveZip>> | undefined;
      if (large) {
        const save = (window as Window & { showSaveFilePicker?: SaveZip }).showSaveFilePicker;
        if (!localMedia || !save) throw new Error("Para ZIP de más de 128 MiB abre SIGNATURE en Chrome o Edge desde localhost.");
        try {
          handle = await save.call(window, { suggestedName: "dealpack-borrador.zip", types: [{ description: "Paquete ZIP", accept: { "application/zip": [".zip"] } }] });
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") return "Guardado cancelado.";
          throw error;
        }
      }
      const { licensePdf, licenseZip } = await import("../lib/dealpack");
      const pdf = await licensePdf({ ...fields, summary: fields.summary || currentSummary });
      if (!zip) download(new Blob([pdf], { type: "application/pdf" }), "dealpack-borrador.pdf");
      else if (handle) {
        const payload = new FormData();
        payload.set("document", new Blob([pdf], { type: "application/pdf" }), "licencia.pdf");
        payload.set("credits", fields.credits);
        for (const file of files) payload.append("attachment", file);
        const response = await request("pack", payload);
        if (!response.body) throw new Error("El ZIP quedó vacío.");
        await response.body.pipeTo(await handle.createWritable());
      } else {
        const result = await licenseZip(pdf, files, fields.credits);
        download(new Blob([result], { type: "application/zip" }), "dealpack-borrador.zip");
      }
    }, "Archivo preparado.");
  }

  return <div className="release-layout">
    <div className="stack">
      <Panel title="Plantilla de licencia">
        <div className="plan-grid">
          {tiers.map(item => <button className="plan" key={item.name} type="button" aria-pressed={fields.kind === item.name}
            onClick={() => set("kind", item.name)}><strong>{item.name}</strong><small>{item.hint}</small></button>)}
        </div>
        <details className="disclosure"><summary>Usar un tipo de licencia propio</summary>
          <Field label="Tipo de licencia"><input value={fields.kind} onChange={event => set("kind", event.target.value)} /></Field>
        </details>
        <button disabled={!imported.title} onClick={() => set("beat", imported.title)}>Usar beat de DROPKIT</button>
        <div className="row">
          <Field label="Beat"><input maxLength={250} value={fields.beat} onChange={event => set("beat", event.target.value)} /></Field>
          <Field label="Comprador"><input maxLength={250} value={fields.buyer} onChange={event => set("buyer", event.target.value)} /></Field>
        </div>
        <div className="row">
          <Field label="Precio"><input type="number" min="0" step=".01" value={fields.price} onChange={event => set("price", event.target.value)} /></Field>
          <Field label="Moneda"><input list="deal-currencies" maxLength={20} value={fields.currency} onChange={event => set("currency", event.target.value)} /></Field>
          <datalist id="deal-currencies">{["USD", "PEN", "EUR", "MXN", "COP", "ARS", "CLP"].map(currency => <option key={currency} value={currency} />)}</datalist>
        </div>
        <Chips options={["0", "29.99", "49.99", "99.99"]} value={fields.price} onSelect={price => set("price", price)} />
        <div className="actions">{geminiReady ? <button disabled={job.busy || !fields.beat.trim()}
          onClick={() => job.run("Revisando presentación de la ficha…", async () => {
            const metadata = Object.fromEntries(Object.keys(dealLabels).map(key => [key, fields[key]]));
            const next: Fields = await (await request("ai", { action: "deal", text: JSON.stringify(metadata) })).json();
            setProposal({ ...next, price: fields.price, currency: fields.currency, kind: fields.kind });
          })}>Revisar presentación</button> : <GeminiSetup />}</div>
        {proposal && <Review key={JSON.stringify(proposal)} proposed={proposal} current={fields} labels={dealLabels}
          apply={changes => { setFields(previous => ({ ...previous, ...changes })); setProposal(undefined); }} />}
      </Panel>
      <Panel title="Términos y créditos">
        {tier && <div className="chips">{tier.topics.map(topic => <button key={topic}
          onClick={() => set("terms", fields.terms + (fields.terms ? "\n\n" : "") + topic + ": ")}>+ {topic}</button>)}</div>}
        <Field label="Términos proporcionados por ti"><textarea rows={7} maxLength={12000} value={fields.terms} onChange={event => set("terms", event.target.value)} /></Field>
        <details className="disclosure"><summary>Añadir créditos</summary>
          <Field label="Créditos"><textarea rows={3} maxLength={5000} value={fields.credits} onChange={event => set("credits", event.target.value)} /></Field>
        </details>
      </Panel>
    </div>
    <Panel title="Armar paquete">
      <div className="license-preview"><small>SIGNATURE / DEALPACK</small><strong>Licencia de beat</strong><span>Borrador sin firma</span></div>
      <Field label="Capacidad del paquete"><select value={budget} onChange={event => setBudget(Number(event.target.value))}>
        {[...new Set([150, 1024, 2048].map(val => Math.min(val, limits.pack)))].map(limit => <option key={limit} value={limit}>{limit >= 1024 ? limit / 1024 + " GiB" : limit + " MiB"}</option>)}
      </select></Field>
      <Field label="Añadir MP3, WAV, stems, portada o créditos"><input type="file" multiple accept=".mp3,.wav,.zip,.png,.jpg,.jpeg,.txt" disabled={job.busy} onChange={event => {
        const next = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        if (next.length) void job.run("Validando adjuntos…", () => {
          const combined = [...files, ...next].filter((file, index, all) => all.findIndex(other =>
            file.name === other.name && file.size === other.size && file.lastModified === other.lastModified) === index);
          if (combined.length > 30 || combined.reduce((size, file) => size + file.size, 0) > budget * MiB ||
              combined.some(file => !file.size || !/\.(mp3|wav|zip|png|jpe?g|txt)$/i.test(file.name))) {
            throw new Error("Usa hasta 30 adjuntos compatibles dentro de la capacidad elegida.");
          }
          setFiles(combined);
        });
      }} /></Field>
      <progress className="pack-capacity" max={budget * MiB} value={Math.min(bytes, budget * MiB)} aria-label="Capacidad ocupada" />
      <p>{(bytes / MiB).toFixed(1)} de {budget} MiB · {files.length} adjuntos</p>
      {bytes > 128 * MiB && <p>El ZIP se guarda desde localhost en Chrome o Edge. Necesitas espacio libre para los archivos temporales y el ZIP.</p>}
      {files.length > 0 && <ul className="records">{files.map((file, index) => <li key={index}>{file.name}
        <button disabled={job.busy} onClick={() => setFiles(files.filter((_, item) => item !== index))}>Quitar</button></li>)}</ul>}
      <details className="disclosure">
        <summary>Revisar resumen del PDF</summary>
        <Field label="Resumen editable"><textarea rows={6} maxLength={12000} value={fields.summary || currentSummary} onChange={event => {
          if (!fields.summary) setSummaryBasis(currentSummary);
          set("summary", event.target.value);
        }} /></Field>
        <div className="actions">
          {fields.summary && <button onClick={() => set("summary", "")}>Actualizar con estos datos</button>}
          {summaryNeedsReview && <button onClick={() => setSummaryBasis(currentSummary)}>Confirmar resumen editado</button>}
        </div>
      </details>
      {summaryNeedsReview && <p className="error">La ficha o los adjuntos cambiaron. Revisa el resumen antes de exportar.</p>}
      <div className="actions">
        <button disabled={job.busy} onClick={() => create(false)}>Descargar PDF</button>
        <button className="primary" disabled={job.busy} onClick={() => create(true)}>Descargar ZIP de licencia</button>
      </div>
      <Status {...job} />
    </Panel>
  </div>;
}
