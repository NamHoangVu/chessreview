import type { ParsedGame } from "@/types";

type OpeningMap = Record<string, [string, string]>;
let cache: Promise<OpeningMap> | null = null;

function load(): Promise<OpeningMap> {
  cache ??= fetch("/openings.json").then((r) => r.json());
  return cache;
}

const epd = (fen: string) => fen.split(" ").slice(0, 4).join(" ");

/** Deepest opening (ECO code + name) matching any position reached in the game. */
export async function findOpening(game: ParsedGame): Promise<{ eco: string; name: string } | null> {
  const map = await load();
  const fens = [game.startFen, ...game.moves.slice(0, 40).map((m) => m.fenAfter)];
  for (let i = fens.length - 1; i >= 0; i--) {
    const hit = map[epd(fens[i])];
    if (hit) return { eco: hit[0], name: hit[1] };
  }
  return null;
}
