export const confidenceBands = [
  { id: "high", label: "Alta", threshold: 0.85 },
  { id: "medium", label: "Media", threshold: 0.60 },
  { id: "low", label: "Baja", threshold: 0.40 },
  { id: "very-low", label: "Muy baja", threshold: 0 },
] as const;

export type ConfidenceBand = typeof confidenceBands[number]["id"];

export function confidenceBand(score: number | null | undefined): ConfidenceBand | undefined {
  if (typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 1) return;
  return confidenceBands.find(band => score >= band.threshold)?.id;
}
