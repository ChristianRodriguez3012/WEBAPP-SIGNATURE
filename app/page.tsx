import { headers } from "next/headers";
import Workbench from "../components/workbench";
import { getLimits } from "../lib/limits";

export const dynamic = "force-dynamic";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ youtube?: string }> }) {
  const query = await searchParams;
  const host = (await headers()).get("host") ?? "";
  const localGeminiReady = process.env.SIGNATURE_LOCAL_MEDIA === "1" && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) &&
    Boolean(process.env.GEMINI_API_KEY?.trim());
  const youtubeReady = Boolean(process.env.YOUTUBE_CLIENT_ID?.trim() && process.env.YOUTUBE_CLIENT_SECRET?.trim());
  return <Workbench key={query.youtube ?? "studio"} limits={getLimits()} localMedia={process.env.SIGNATURE_LOCAL_MEDIA === "1"}
    geminiReady={localGeminiReady} youtubeReady={youtubeReady} openIndex={Boolean(query.youtube)} />;
}
