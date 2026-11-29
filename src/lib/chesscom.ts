/** Client helper for our /api/chesscom proxy, with an in-memory cache and request throttling. */

export interface ChessComSide {
  username: string;
  rating: number;
  result: string;
}

export interface ChessComGame {
  url: string;
  pgn: string;
  timeControl: string;
  timeClass: string;
  endTime: number;
  white: ChessComSide;
  black: ChessComSide;
}

const cache = new Map<string, { at: number; games: ChessComGame[] }>();
const TTL_MS = 5 * 60 * 1000;
let lastRequest = 0;
const MIN_GAP_MS = 1000;

export class ChessComError extends Error {
  constructor(public kind: "not_found" | "upstream" | "bad_username") {
    super(kind);
  }
}

export async function fetchRecentGames(username: string): Promise<ChessComGame[]> {
  const user = username.trim().toLowerCase();
  const hit = cache.get(user);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.games;

  const wait = lastRequest + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequest = Date.now();

  const res = await fetch(`/api/chesscom?user=${encodeURIComponent(user)}`);
  if (res.status === 404) throw new ChessComError("not_found");
  if (res.status === 400) throw new ChessComError("bad_username");
  if (!res.ok) throw new ChessComError("upstream");
  const data = (await res.json()) as { games: ChessComGame[] };
  cache.set(user, { at: Date.now(), games: data.games });
  return data.games;
}
