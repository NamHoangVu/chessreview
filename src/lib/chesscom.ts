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
const TTL_MS = 60 * 1000;
let lastRequest = 0;
const MIN_GAP_MS = 1000;

export class ChessComError extends Error {
  constructor(public kind: "not_found" | "upstream" | "bad_username") {
    super(kind);
  }
}

/** `fresh` skips every cache (browser, our server, CDN) – used by the Refresh button. */
export async function fetchRecentGames(username: string, fresh = false, limit = 20): Promise<ChessComGame[]> {
  const user = username.trim().toLowerCase();
  const key = limit === 20 ? user : `${user}|${limit}`;
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return hit.games;

  const wait = lastRequest + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequest = Date.now();

  const res = await fetch(
    `/api/chesscom?user=${encodeURIComponent(user)}${limit !== 20 ? `&limit=${limit}` : ""}${fresh ? "&fresh=1" : ""}`,
    fresh ? { cache: "no-store" } : undefined,
  );
  if (res.status === 404) throw new ChessComError("not_found");
  if (res.status === 400) throw new ChessComError("bad_username");
  if (!res.ok) throw new ChessComError("upstream");
  const data = (await res.json()) as { games: ChessComGame[] };
  cache.set(key, { at: Date.now(), games: data.games });
  return data.games;
}

export interface PlayerGame {
  endTime: number;
  timeClass: string;
  white: ChessComSide;
  black: ChessComSide;
  /** First plies in SAN, used to work out which opening was played. */
  moves: string[];
}

export interface ProfileData {
  user: string;
  profile: { joined?: number; title?: string; country?: string };
  /** All-time rating and W/L/D record per time class (daily, rapid, blitz, bullet). */
  stats: Record<string, { rating?: number; best?: number; win: number; loss: number; draw: number }>;
  games: PlayerGame[];
}

const profileCache = new Map<string, { at: number; data: ProfileData }>();

export async function fetchProfile(username: string, fresh = false): Promise<ProfileData> {
  const user = username.trim().toLowerCase();
  const hit = profileCache.get(user);
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return hit.data;

  const wait = lastRequest + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequest = Date.now();

  const res = await fetch(`/api/chesscom/profile?user=${encodeURIComponent(user)}${fresh ? "&fresh=1" : ""}`, fresh ? { cache: "no-store" } : undefined);
  if (res.status === 404) throw new ChessComError("not_found");
  if (res.status === 400) throw new ChessComError("bad_username");
  if (!res.ok) throw new ChessComError("upstream");
  const data = (await res.json()) as ProfileData;
  profileCache.set(user, { at: Date.now(), data });
  return data;
}
