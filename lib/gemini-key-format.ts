// Google AI Studio can issue keys with a dot-separated prefix.
export function isGeminiKeyFormat(value: string) {
  return /^[A-Za-z0-9_.-]{20,160}$/.test(value);
}
