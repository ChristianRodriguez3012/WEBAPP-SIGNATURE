import type { LyricVersion } from "./history";
import type { Fields } from "../fields";
import type { LocalTranscription, TranscriptionLanguage } from "./transcription";

export const draftKey = "signature.takenote.draft.v1";

export type DraftAudio = Pick<File, "name" | "size" | "lastModified">;

export type TakenoteDraft = {
  version: 1;
  source?: DraftAudio;
  values: Fields;
  versions?: LyricVersion[];
  transcription?: LocalTranscription;
  reference: string;
  language: TranscriptionLanguage;
};

export function sameDraftAudio(source: DraftAudio, file: DraftAudio) {
  return source.name === file.name && source.size === file.size && source.lastModified === file.lastModified;
}

export function readDraft(raw: string | null): TakenoteDraft | undefined {
  if (raw === null) return;
  const draft = JSON.parse(raw) as TakenoteDraft;
  if (draft?.version !== 1 || !draft.values ||
      !["lyrics", "lrc", "language", "notes"].every(key => typeof draft.values[key] === "string") ||
      typeof draft.reference !== "string" || !["auto", "es", "en"].includes(draft.language)) {
    throw new Error("Formato de borrador incompatible.");
  }
  return draft;
}
