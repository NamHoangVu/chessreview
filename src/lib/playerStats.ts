import type { PlayerGame } from "@/lib/chesscom";
import { openingForSans } from "@/lib/openings";

type Outcome = "win" | "draw" | "loss";
type OpeningMap = Parameters<typeof openingForSans>[0];

export interface Tally {
  games: number;
  win: number;
  draw: number;
  loss: number;
}

export interface OpeningStat extends Tally {
  name: string;
  /** Score in percent: (wins + half the draws) / games. */
  score: number;
}

export interface PlayerStats {
  sample: number;
  from: number;
  to: number;
  total: Tally;
  white: Tally;
  black: Tally;
  byTimeClass: Record<string, Tally>;
  /** Reasons the player lost / won, e.g. { resigned: 12, timeout: 4 }. */
  lossReasons: Record<string, number>;
  winReasons: Record<string, number>;
  openingsWhite: OpeningStat[];
  openingsBlack: OpeningStat[];
  /** Rating after each game in the most-played time class, oldest first. */
  ratingSeries: { time: number; rating: number }[];
  ratingTimeClass: string | null;
  /** Latest results, newest first. */
  form: Outcome[];
  longestWinStreak: number;
  avgOpponentRating: number | null;
  insights: string[];
}

const DRAW_RESULTS = new Set(["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"]);

const emptyTally = (): Tally => ({ games: 0, win: 0, draw: 0, loss: 0 });

function add(t: Tally, o: Outcome) {
  t.games++;
  t[o]++;
}

export const scorePct = (t: Tally) => (t.games ? ((t.win + t.draw / 2) / t.games) * 100 : 0);

/** "Sicilian Defense: Najdorf Variation" -> "Sicilian Defense" so many lines group into one family. */
const family = (name: string) => name.split(":")[0].trim();

function rankOpenings(map: Map<string, Tally>): OpeningStat[] {
  return [...map.entries()]
    .map(([name, t]) => ({ name, ...t, score: scorePct(t) }))
    .sort((a, b) => b.games - a.games || b.score - a.score);
}

export function computeStats(username: string, games: PlayerGame[], openings: OpeningMap): PlayerStats {
  const user = username.toLowerCase();
  const total = emptyTally();
  const white = emptyTally();
  const black = emptyTally();
  const byTimeClass: Record<string, Tally> = {};
  const lossReasons: Record<string, number> = {};
  const winReasons: Record<string, number> = {};
  const wOpen = new Map<string, Tally>();
  const bOpen = new Map<string, Tally>();
  const results: { time: number; outcome: Outcome; timeClass: string; rating: number }[] = [];
  let oppRatingSum = 0;
  let oppRatingN = 0;

  for (const g of games) {
    const isWhite = g.white.username.toLowerCase() === user;
    const me = isWhite ? g.white : g.black;
    const opp = isWhite ? g.black : g.white;
    const outcome: Outcome = me.result === "win" ? "win" : DRAW_RESULTS.has(me.result) ? "draw" : "loss";

    add(total, outcome);
    add(isWhite ? white : black, outcome);
    add((byTimeClass[g.timeClass] ??= emptyTally()), outcome);
    if (outcome === "loss") lossReasons[me.result] = (lossReasons[me.result] ?? 0) + 1;
    if (outcome === "win") winReasons[opp.result] = (winReasons[opp.result] ?? 0) + 1;
    if (opp.rating) {
      oppRatingSum += opp.rating;
      oppRatingN++;
    }

    const op = openingForSans(openings, g.moves);
    if (op) {
      const bucket = isWhite ? wOpen : bOpen;
      const key = family(op.name);
      let tally = bucket.get(key);
      if (!tally) bucket.set(key, (tally = emptyTally()));
      add(tally, outcome);
    }
    results.push({ time: g.endTime, outcome, timeClass: g.timeClass, rating: me.rating });
  }

  results.sort((a, b) => a.time - b.time);

  // Rating trend for the time class played most.
  const ratingTimeClass = Object.entries(byTimeClass).sort((a, b) => b[1].games - a[1].games)[0]?.[0] ?? null;
  const ratingSeries = results
    .filter((r) => r.timeClass === ratingTimeClass && r.rating)
    .map((r) => ({ time: r.time, rating: r.rating }));

  let streak = 0;
  let longestWinStreak = 0;
  for (const r of results) {
    streak = r.outcome === "win" ? streak + 1 : 0;
    longestWinStreak = Math.max(longestWinStreak, streak);
  }

  const openingsWhite = rankOpenings(wOpen);
  const openingsBlack = rankOpenings(bOpen);

  const stats: PlayerStats = {
    sample: games.length,
    from: results[0]?.time ?? 0,
    to: results[results.length - 1]?.time ?? 0,
    total,
    white,
    black,
    byTimeClass,
    lossReasons,
    winReasons,
    openingsWhite,
    openingsBlack,
    ratingSeries,
    ratingTimeClass,
    form: results
      .slice(-10)
      .reverse()
      .map((r) => r.outcome),
    longestWinStreak,
    avgOpponentRating: oppRatingN ? Math.round(oppRatingSum / oppRatingN) : null,
    insights: [],
  };
  stats.insights = buildInsights(username, stats);
  return stats;
}

const MIN_OPENING_GAMES = 5;

function buildInsights(user: string, s: PlayerStats): string[] {
  const out: string[] = [];
  const pct = (n: number) => `${Math.round(n)}%`;

  for (const [side, list] of [
    ["White", s.openingsWhite],
    ["Black", s.openingsBlack],
  ] as const) {
    const eligible = list.filter((o) => o.games >= MIN_OPENING_GAMES);
    const best = [...eligible].sort((a, b) => b.score - a.score)[0];
    const worst = [...eligible].sort((a, b) => a.score - b.score)[0];
    if (best && best.score >= 55)
      out.push(`Best opening as ${side}: ${best.name}, scoring ${pct(best.score)} over ${best.games} games.`);
    if (worst && worst.score < 45 && worst !== best)
      out.push(`Struggles most as ${side} in the ${worst.name}, scoring only ${pct(worst.score)} over ${worst.games} games.`);
  }

  if (s.white.games >= 10 && s.black.games >= 10) {
    const diff = scorePct(s.white) - scorePct(s.black);
    if (Math.abs(diff) >= 10)
      out.push(
        `${user} scores noticeably better with ${diff > 0 ? "White" : "Black"} (${pct(scorePct(diff > 0 ? s.white : s.black))} vs ${pct(scorePct(diff > 0 ? s.black : s.white))}).`,
      );
  }

  const losses = s.total.loss;
  if (losses >= 5) {
    const onTime = s.lossReasons.timeout ?? 0;
    if (onTime / losses >= 0.25)
      out.push(`${pct((onTime / losses) * 100)} of the losses come from running out of time. Clock management may be worth working on.`);
    const mated = s.lossReasons.checkmated ?? 0;
    if (mated / losses >= 0.5) out.push(`${pct((mated / losses) * 100)} of the losses end in checkmate, so king safety and tactics deserve a look.`);
  }

  if (s.longestWinStreak >= 5) out.push(`Longest winning streak in this sample: ${s.longestWinStreak} games.`);
  return out;
}
