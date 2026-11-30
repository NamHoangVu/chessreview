import type { NextRequest } from "next/server";
import { CACHE_SECONDS, USERNAME_RE, getJson, type RawGame } from "@/lib/chesscomUpstream";

/**
 * Stateless, read-only aggregation of public Chess.com Published-Data endpoints
 * (profile, stats and recent monthly archives) for the player-profile view.
 * Requests are made one at a time. Nothing is stored.
 */
export const maxDuration = 30;

const MAX_MONTHS = 6;
const MAX_GAMES = 300;
const MAX_OPENING_PLIES = 24;
const TIME_CLASSES = ["chess_daily", "chess_rapid", "chess_blitz", "chess_bullet"] as const;

/** First plies of the game in SAN, with clocks, comments and move numbers removed. */
function openingMoves(pgn: string): string[] {
  // Header tags end with `"]`. Clock comments also contain "]" (e.g. [%clk 0:03:00]) but never preceded by a quote,
  // so searching for `"]` skips past the headers without touching the move text.
  const body = pgn.slice(pgn.lastIndexOf('"]') + 2);
  return body
    .replace(/\{[^}]*\}/g, " ")
    .replace(/\d+\.(\.\.)?/g, " ")
    .split(/\s+/)
    .filter((tok) => tok && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok))
    .slice(0, MAX_OPENING_PLIES);
}

interface SlimSide {
  username: string;
  rating: number;
  result: string;
}

export async function GET(request: NextRequest) {
  const user = (request.nextUrl.searchParams.get("user") ?? "").trim().toLowerCase();
  if (!USERNAME_RE.test(user)) return Response.json({ error: "bad_username" }, { status: 400 });
  const fresh = request.nextUrl.searchParams.get("fresh") === "1";

  try {
    const profile = await getJson(`https://api.chess.com/pub/player/${user}`, fresh);
    if (!profile) return Response.json({ error: "not_found" }, { status: 404 });
    const stats = await getJson(`https://api.chess.com/pub/player/${user}/stats`, fresh);
    const archives = await getJson(`https://api.chess.com/pub/player/${user}/games/archives`, fresh);

    const months: string[] = (archives?.archives ?? []).slice(-MAX_MONTHS).reverse();
    const games: { endTime: number; timeClass: string; white: SlimSide; black: SlimSide; moves: string[] }[] = [];
    const side = (s: SlimSide): SlimSide => ({ username: s.username, rating: s.rating, result: s.result });

    for (const monthUrl of months) {
      if (!monthUrl.startsWith(`https://api.chess.com/pub/player/${user}/games/`)) continue;
      const month = await getJson(monthUrl, fresh);
      const list: RawGame[] = (month?.games ?? []).filter((g: RawGame) => g.pgn && (g.rules ?? "chess") === "chess");
      for (const g of list.reverse()) {
        games.push({
          endTime: g.end_time,
          timeClass: g.time_class,
          white: side(g.white),
          black: side(g.black),
          moves: openingMoves(g.pgn as string),
        });
      }
      if (games.length >= MAX_GAMES) break;
    }

    const slimStats: Record<string, { rating?: number; best?: number; win: number; loss: number; draw: number }> = {};
    for (const key of TIME_CLASSES) {
      const s = stats?.[key];
      if (!s) continue;
      slimStats[key.replace("chess_", "")] = {
        rating: s.last?.rating,
        best: s.best?.rating,
        win: s.record?.win ?? 0,
        loss: s.record?.loss ?? 0,
        draw: s.record?.draw ?? 0,
      };
    }

    return Response.json(
      {
        user,
        profile: {
          joined: profile.joined as number | undefined,
          title: profile.title as string | undefined,
          country: typeof profile.country === "string" ? profile.country.split("/").pop() : undefined,
        },
        stats: slimStats,
        games: games.slice(0, MAX_GAMES),
      },
      { headers: { "Cache-Control": fresh ? "no-store" : `public, s-maxage=${CACHE_SECONDS}, stale-while-revalidate=${CACHE_SECONDS * 2}` } },
    );
  } catch {
    return Response.json({ error: "upstream" }, { status: 502 });
  }
}
