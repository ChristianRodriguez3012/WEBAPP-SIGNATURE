import Workbench from "../components/workbench";
import { getLimits } from "../lib/limits";

export const dynamic = "force-dynamic";

export default function HomePage() {
  return <Workbench limits={getLimits()} localMedia={process.env.SIGNATURE_LOCAL_MEDIA === "1"} />;
}
