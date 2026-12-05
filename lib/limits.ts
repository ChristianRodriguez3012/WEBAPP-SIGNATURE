export const MiB = 1024 * 1024;
export const defaults = { audio: 180, image: 24, transcription: 12, duration: 900, pack: 2048 };

export function getLimits() {
  const names = {
    audio: process.env.SIGNATURE_AUDIO_MB,
    image: process.env.SIGNATURE_IMAGE_MB,
    transcription: process.env.SIGNATURE_TRANSCRIPTION_MB,
    duration: process.env.SIGNATURE_DURATION_SECONDS,
    pack: process.env.SIGNATURE_PACK_MB,
  };
  return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => {
    const value = Number(names[key as keyof typeof names]);
    return [key, Number.isInteger(value) && value > 0 && value <= fallback ? value : fallback];
  })) as typeof defaults;
}
