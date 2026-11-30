/**
 * Server-side helpers for the public Chess.com Published-Data API.
 * Used only by our stateless route handlers; nothing is stored.
 */
export const UA = "ChessAnalysis/0.1 (open-source post-game analysis; uses the public Published-Data API)";
export const USERNAME_RE = /^[A-Za-z0-9_-]{2,40}$/;

/** How long upstream responses may be cached (seconds). Short, so a game that was just played shows up quickly. */
export const CACHE_SECONDS = 60;

/** GET a JSON document from the Chess.com API. Returns null on 404. `fresh` bypasses all caching. */
export async function getJson(url: string, fresh = false) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    ...(fresh ? { cache: "no-store" as const } : { next: { revalidate: CACHE_SECONDS } }),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`upstream ${res.status}`);
  return res.json();
}

export interface RawSide {
  username: string;
  rating: number;
  result: string;
}

export interface RawGame {
  url: string;
  pgn?: string;
  time_control: string;
  time_class: string;
  end_time: number;
  rules?: string;
  white: RawSide;
  black: RawSide;
}
