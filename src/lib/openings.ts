import { Chess } from "chess.js";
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

/**
 * For each position of the game (index 0 = start), the opening name if that exact
 * position is in the Lichess dataset, else null. Used to flag "book" moves.
 */
export async function findBookNames(game: ParsedGame): Promise<(string | null)[]> {
  const map = await load();
  const fens = [game.startFen, ...game.moves.map((m) => m.fenAfter)];
  return fens.map((f) => map[epd(f)]?.[1] ?? null);
}

/**
 * Link to the Lichess page for an opening. Our opening names come from the Lichess chess-openings dataset, and Lichess
 * has a page for every entry in it (address = the name with spaces as underscores and without colons, commas and
 * apostrophes), so every opening links to the same site.
 */
export function openingExplainerUrl(name: string): string {
  const slug = name
    .replace(/['’]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `https://lichess.org/opening/${slug}`;
}

/** Load the openings dataset (shared, cached). */
export function loadOpeningMap(): Promise<OpeningMap> {
  return load();
}

/** Deepest opening reached while replaying `sans` from the start position. */
export function openingForSans(map: OpeningMap, sans: string[]): { eco: string; name: string } | null {
  const chess = new Chess();
  let found: { eco: string; name: string } | null = null;
  for (const san of sans) {
    try {
      chess.move(san);
    } catch {
      break;
    }
    const hit = map[epd(chess.fen())];
    if (hit) found = { eco: hit[0], name: hit[1] };
  }
  return found;
}
