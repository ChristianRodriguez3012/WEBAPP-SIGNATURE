"use client";

import { useBlobUrl } from "./common";

export function TakenoteStemAudio({ file, register }: { file: File; register: (audio: HTMLAudioElement | null) => void }) {
  const url = useBlobUrl(file);
  return url ? <audio ref={register} src={url} preload="auto" hidden /> : null;
}
