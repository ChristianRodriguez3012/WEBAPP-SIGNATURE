"use client";

import { useEffect, useState } from "react";
import { youtubePrivacy, type ChannelPage } from "../lib/youtube";
import { Field, Panel, Status, useJob } from "./common";

export function Channel({ ready }: { ready: boolean }) {
  const [page, setPage] = useState<ChannelPage>();
  const [query, setQuery] = useState("");
  const [currentPage, setCurrentPage] = useState("");
  const [privacy, setPrivacy] = useState("");
  const [order, setOrder] = useState("recent");
  const [notice, setNotice] = useState("");
  const job = useJob();

  async function getPage(token = "") {
    const response = await fetch("/api/youtube/videos?" + new URLSearchParams({ page: token }), { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    setPage(data);
    setCurrentPage(token);
  }

  useEffect(() => {
    const result = new URLSearchParams(location.search).get("youtube");
    if (result === "connected") void job.run("Cargando tu canal…", () => getPage(), "Canal sincronizado.");
    else if (result === "cancelled") setNotice("Se canceló la conexión de YouTube.");
    else if (result === "host") setNotice("Abre SIGNATURE en la dirección exacta registrada para OAuth. Por defecto es http://localhost:3000.");
    else if (result === "failed") setNotice("La conexión falló. Revisa el cliente OAuth y su URL de retorno.");
    // The redirect result is read once when the browser mounts the module.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visible = page?.videos.filter(video => video.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()) && (!privacy || video.privacy === privacy));
  if (order === "views") visible?.sort((a, b) => Number(b.views || 0) - Number(a.views || 0));
  if (order === "oldest") visible?.sort((a, b) => a.date.localeCompare(b.date));
  if (order === "recent") visible?.sort((a, b) => b.date.localeCompare(a.date));

  return <Panel title={page?.channel || "Mi canal de YouTube"}>
    <div className="actions">
      {ready && <form action="/api/youtube/connect" method="post"><button className="primary" type="submit">Conectar YouTube</button></form>}
      {ready && <button disabled={job.busy} onClick={() => job.run("Cargando videos…", () => getPage(), "Canal actualizado.")}>Actualizar tabla</button>}
      {page && <button disabled={job.busy} onClick={() => job.run("Cerrando sesión…", async () => {
        const response = await fetch("/api/youtube/disconnect", { method: "POST" });
        if (!response.ok) throw new Error("No se pudo desconectar la cuenta.");
        setPage(undefined);
      }, "Cuenta desconectada.")}>Desconectar</button>}
    </div>
    {notice && <p role="status">{notice}</p>}
    {!ready && <details className="setup-note"><summary>Configurar conexión de YouTube</summary>
      <p>Activa YouTube Data API v3 y añade un cliente OAuth web en <code>.env.local</code>. El README explica qué URL registrar.</p>
    </details>}
    {page ? <>
      <div className="row">
        <Field label="Buscar en esta página"><input value={query} onChange={event => setQuery(event.target.value)} /></Field>
        <Field label="Visibilidad"><select value={privacy} onChange={event => setPrivacy(event.target.value)}>
          <option value="">Todas</option>{Object.entries(youtubePrivacy).map(([key, value]) => <option value={key} key={key}>{value}</option>)}</select></Field>
        <Field label="Ordenar"><select value={order} onChange={event => setOrder(event.target.value)}>
          <option value="recent">Recientes</option><option value="oldest">Antiguos</option><option value="views">Más vistas</option></select></Field>
      </div>
      <div className="table-scroll"><table className="channel-table">
        <thead><tr><th>Video</th><th>Visibilidad</th><th>Publicado</th><th>Vistas</th><th>Gestión</th></tr></thead>
        <tbody>{visible?.map(video => <tr key={video.id}>
          <td><a href={"https://www.youtube.com/watch?v=" + video.id} target="_blank" rel="noreferrer">{video.title}</a></td>
          <td>{youtubePrivacy[video.privacy] || video.privacy}</td>
          <td>{video.date ? new Intl.DateTimeFormat("es", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(video.date)) : "—"}</td>
          <td>{video.views ? Number(video.views).toLocaleString("es") : "—"}</td>
          <td><a className="channel-link" href={"https://studio.youtube.com/video/" + video.id + "/edit"} target="_blank" rel="noreferrer">Editar en Studio ↗</a></td>
        </tr>)}</tbody>
      </table></div>
      {!visible?.length && <p>No hay videos con estos filtros.</p>}
      <div className="actions"><small>{page.total} videos en el canal · {visible?.length} mostrados</small>
        {currentPage && <button disabled={job.busy} onClick={() => job.run("Regresando a los videos recientes…", () => getPage())}>Primera página</button>}
        {page.next && <button disabled={job.busy} onClick={() => job.run("Cargando más videos…", () => getPage(page.next))}>Siguiente página</button>}
      </div>
    </> : <p>Conecta tu cuenta para ver tus videos, su estado y sus vistas. Las ediciones se abren en YouTube Studio.</p>}
    <Status {...job} />
  </Panel>;
}
