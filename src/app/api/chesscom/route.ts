import type { NextRequest } from "next/server";

/**
 * Stateless, read-only proxy for the public Chess.com Published-Data API.
 * It exists only because browsers cannot set a User-Agent header. Nothing is stored.
 * The upstream URL is built here from a validated username, so this is not an open proxy.
 */
const UA = "ChessAnalysis/0.1 (open-source post-game analysis; uses the public Published-Data API)";
const USERNAME_RE = /^[A-Za-z0-9_-]{2,40}$/;
const MAX_GAMES = 20;

async function getJson(url: string) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    next: { revalidate: 300 },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`upstream ${res.status}`);
  return res.json();
}

interface RawGame {
  url: string;
  pgn?: string;
  time_control: string;
  time_class: string;
  end_time: number;
  rules?: string;
  white: { username: string; rating: number; result: string };
  black: { username: string; rating: number; result: string };
}

export async function GET(request: NextRequest) {
  const user = (request.nextUrl.searchParams.get("user") ?? "").trim().toLowerCase();
  if (!USERNAME_RE.test(user)) return Response.json({ error: "bad_username" }, { status: 400 });

  try {
    const archives = await getJson(`https://api.chess.com/pub/player/${user}/games/archives`);
    if (!archives) return Response.json({ error: "not_found" }, { status: 404 });
    const months: string[] = (archives.archives ?? []).slice(-3).reverse();

    const games: RawGame[] = [];
    // Fetch sequentially (one request at a time) and stop as soon as we have enough games.
    for (const monthUrl of months) {
      if (!monthUrl.startsWith(`https://api.chess.com/pub/player/${user}/games/`)) continue;
      const month = await getJson(monthUrl);
      const list: RawGame[] = (month?.games ?? []).filter((g: RawGame) => g.pgn && (g.rules ?? "chess") === "chess");
      games.push(...list.reverse());
      if (games.length >= MAX_GAMES) break;
    }

    const slim = games.slice(0, MAX_GAMES).map((g) => ({
      url: g.url,
      pgn: g.pgn,
      timeControl: g.time_control,
      timeClass: g.time_class,
      endTime: g.end_time,
      white: g.white,
      black: g.black,
    }));
    return Response.json(
      { user, games: slim },
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } },
    );
  } catch {
    return Response.json({ error: "upstream" }, { status: 502 });
  }
}
