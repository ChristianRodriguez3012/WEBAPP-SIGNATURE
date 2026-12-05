import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { isLocalHost, isLocalRequest } from "../../../../lib/local-files";
import type { ChannelPage } from "../../../../lib/youtube";

const sessionKey = "signature-channel";
const flowKey = "signature-youtube-flow";
const cookie = { httpOnly: true, sameSite: "lax" as const, path: "/api/youtube" };
const api = "https://www.googleapis.com/youtube/v3/";
const tokens = new Map<string, { token: string; expires: number }>();

function settings() {
  const id = process.env.YOUTUBE_CLIENT_ID?.trim();
  const secret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
  const redirect = process.env.YOUTUBE_REDIRECT_URI?.trim() || "http://localhost:3000/api/youtube/callback";
  if (!id || !secret || !/^http:\/\/(localhost|127\.0\.0\.1):\d+\/api\/youtube\/callback$/.test(redirect)) return;
  return { id, secret, redirect };
}

function back(request: Request, state: string) {
  const host = request.headers.get("host")!;
  return Response.redirect("http://" + host + "/?youtube=" + state, 303);
}

async function yt(resource: string, params: Record<string, string>, token: string) {
  const response = await fetch(api + resource + "?" + new URLSearchParams(params), {
    headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(response.status === 401 ? "La sesión caducó. Vuelve a conectar tu cuenta." :
    response.status === 403 ? "YouTube denegó el permiso o alcanzaste el límite de cuota." : "YouTube no pudo cargar tu canal.");
  return response.json();
}

export async function GET(request: Request, context: RouteContext<"/api/youtube/[action]">) {
  const { action } = await context.params;
  if (!(action === "callback" ? isLocalHost(request) : isLocalRequest(request))) {
    return Response.json({ error: "Abre SIGNATURE en localhost para conectar YouTube." }, { status: 403 });
  }
  const config = settings();
  const store = await cookies();
  const query = new URL(request.url).searchParams;
  if (action === "callback") {
    const [expected, verifier] = (store.get(flowKey)?.value ?? "").split(".");
    store.set(flowKey, "", { ...cookie, maxAge: 0 });
    const state = query.get("state") || "";
    const code = query.get("code");
    if (!config || new URL(config.redirect).host !== request.headers.get("host") || !code || !verifier || !expected || !/^[A-Za-z0-9_-]+$/.test(state) || expected.length !== state.length ||
      !timingSafeEqual(Buffer.from(expected), Buffer.from(state, "ascii"))) return back(request, "cancelled");
    try {
      const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST", signal: AbortSignal.timeout(15000),
        body: new URLSearchParams({ client_id: config.id, client_secret: config.secret, code_verifier: verifier,
          code, redirect_uri: config.redirect, grant_type: "authorization_code" }),
      });
      if (!response.ok) return back(request, "failed");
      const { access_token, expires_in } = await response.json();
      if (typeof access_token !== "string" || !Number.isFinite(expires_in) || expires_in <= 0) return back(request, "failed");
      const now = Date.now();
      for (const [id, entry] of tokens) if (entry.expires <= now) tokens.delete(id);
      const previous = store.get(sessionKey)?.value;
      if (previous) tokens.delete(previous);
      if (tokens.size >= 32) return back(request, "failed");
      const session = randomBytes(32).toString("base64url");
      tokens.set(session, { token: access_token, expires: now + expires_in * 1000 });
      store.set(sessionKey, session, { ...cookie, maxAge: expires_in });
      return back(request, "connected");
    } catch { return back(request, "failed"); }
  }

  if (action !== "videos") return Response.json({ error: "Ruta desconocida." }, { status: 404 });
  const id = store.get(sessionKey)?.value;
  const session = id ? tokens.get(id) : undefined;
  if (!config || !session || session.expires <= Date.now()) return Response.json({ error: "Conecta tu cuenta de YouTube." }, { status: 401 });
  const page = query.get("page") || "";
  if (page.length > 200) return Response.json({ error: "Página inválida." }, { status: 400 });
  try {
    const { items } = await yt("channels", { mine: "true", part: "snippet,contentDetails" }, session.token);
    const channel = items?.[0];
    const playlist = channel?.contentDetails?.relatedPlaylists?.uploads;
    if (!playlist) return Response.json({ error: "La cuenta no tiene un canal de YouTube disponible." }, { status: 422 });
    const result = await yt("playlistItems", { playlistId: playlist, part: "contentDetails", maxResults: "50", ...(page ? { pageToken: page } : {}) }, session.token);
    const ids: string[] = (result.items ?? []).map((item: { contentDetails?: { videoId?: string } }) => item.contentDetails?.videoId)
      .filter((id: unknown) => typeof id === "string" && /^[\w-]{11}$/.test(id));
    const records = ids.length ? await yt("videos", { id: ids.join(","), part: "snippet,status,statistics" }, session.token) : { items: [] };
    const videos: ChannelPage["videos"] = records.items.map((item: { id: string; snippet: { title: string; publishedAt: string }; status: { privacyStatus: string }; statistics?: { viewCount?: string } }) => ({
      id: item.id, title: item.snippet.title, date: item.snippet.publishedAt, privacy: item.status.privacyStatus,
      views: item.statistics?.viewCount ?? "",
    }));
    return Response.json({ channel: channel.snippet.title, videos, next: result.nextPageToken || "", total: result.pageInfo?.totalResults ?? videos.length } satisfies ChannelPage);
  } catch (error) {
    return Response.json({ error: error instanceof Error && error.message.startsWith("YouTube") ? error.message : "No se pudo consultar el canal. Si tu sesión caducó, vuelve a conectar." }, { status: 502 });
  }
}

export async function POST(request: Request, context: RouteContext<"/api/youtube/[action]">) {
  if (!isLocalRequest(request)) return Response.json({ error: "Usa SIGNATURE desde localhost." }, { status: 403 });
  const { action } = await context.params;
  const store = await cookies();
  if (action === "disconnect") {
    const session = store.get(sessionKey)?.value;
    if (session) tokens.delete(session);
    store.set(sessionKey, "", { ...cookie, maxAge: 0 });
    return new Response(null, { status: 204 });
  }
  const config = settings();
  if (!config || action !== "connect") return back(request, "failed");
  if (new URL(config.redirect).host !== request.headers.get("host")) return back(request, "host");
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  store.set(flowKey, state + "." + verifier, { ...cookie, maxAge: 600 });
  const query = new URLSearchParams({ client_id: config.id, redirect_uri: config.redirect,
    response_type: "code", scope: "https://www.googleapis.com/auth/youtube.readonly", state,
    code_challenge_method: "S256", code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    prompt: "select_account", access_type: "online",
  });
  return Response.redirect("https://accounts.google.com/o/oauth2/v2/auth?" + query, 303);
}
