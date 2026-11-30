/**
 * Analysis levels. Depth is per position; search time grows roughly 3–4x for every +2 depth.
 * Measured with the bundled Stockfish lite (single thread) on a desktop, 40-move game (~80 positions):
 *   depth 14 ≈ 5 s, 16 ≈ 20 s, 18 ≈ 1 min, 20 ≈ 3 min (too slow to offer).
 * Below ~12 evaluations become noisy and move classes unreliable, so Fast stays at 14.
 */
export type Preset = "fast" | "standard" | "thorough";
export type Level = "auto" | Preset;

export const PRESETS: Record<Preset, { label: string; depth: number; hint: string }> = {
  fast: { label: "Fast", depth: 14, hint: "Depth 14 · about 5 seconds for a 40-move game" },
  standard: { label: "Standard", depth: 16, hint: "Depth 16 · about 20 seconds for a 40-move game" },
  thorough: { label: "Thorough", depth: 18, hint: "Depth 18 · about 1 minute for a 40-move game" },
};

export const AUTO_HINT =
  "Picks the level from your rating in each game: Fast under 1000, Standard from 1000 to 1999, Thorough from 2000. Lower-rated games have bigger mistakes that are easy to spot; stronger games need a deeper search to separate small inaccuracies.";

/** Level suggested for a given rating. Unknown rating -> Standard. */
export function presetForRating(rating?: number): Preset {
  if (!rating) return "standard";
  if (rating < 1000) return "fast";
  if (rating >= 2000) return "thorough";
  return "standard";
}

/** Resolve the user's choice (possibly "auto") into a concrete preset and depth. */
export function resolveLevel(level: Level, rating?: number): { preset: Preset; depth: number } {
  const preset = level === "auto" ? presetForRating(rating) : level;
  return { preset, depth: PRESETS[preset].depth };
}
