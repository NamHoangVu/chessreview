import { Chess } from "chess.js";
import { analyseGame } from "@/lib/analysis";
import type { ChessComGame } from "@/lib/chesscom";
import { classifyGame, summarise, winPercent } from "@/lib/classify";
import { explainMove, type ErrorKind } from "@/lib/explain";
import { parsePgn } from "@/lib/pgn";
import type { Color, GameMove, MoveClass, ParsedGame } from "@/types";

/**
 * "Coach": analyses a player's recent games with the engine and looks for patterns in their mistakes:
 * what kind of mistakes cost the most, in which phase of the game, and under which circumstances.
 * Everything runs in the browser; nothing is stored on a server.
 */

/** Fast level: a coach report covers many games, so each one has to be quick (about 8 s per game). */
export const COACH_DEPTH = 14;
export const SECONDS_PER_GAME = 8;

export type Phase = "opening" | "middlegame" | "endgame";

export interface CoachMove {
  /** 1-based half-move number in the game (what the board shows after the move). */
  ply: number;
  moveNumber: number;
  san: string;
  cls: MoveClass;
  /** Win-probability points lost (0–100). */
  winLoss: number;
  phase: Phase;
  /** The piece that was moved (p, n, b, r, q, k). */
  piece: string;
  /** For inaccuracies and worse: what kind of mistake it was. */
  kind: ErrorKind | null;
  /** Share of the starting clock that was left after this move (0–1), if the PGN has clock data. */
  clockFrac: number | null;
}

export interface CoachGame {
  source: ChessComGame;
  userColor: Color;
  opponent: string;
  opponentRating: number;
  result: "win" | "draw" | "loss";
  /** How the player's side ended the game according to Chess.com (e.g. "resigned", "timeout"). */
  reason: string;
  /** The player's own moves only. */
  moves: CoachMove[];
  accuracy: number;
  /** The best chance of winning (0–1) the player had at any point of the game. */
  maxChance: number;
}

const BAD = new Set<MoveClass>(["inaccuracy", "mistake", "miss", "blunder"]);
const SERIOUS = new Set<MoveClass>(["mistake", "miss", "blunder"]);
const DRAW_RESULTS = new Set(["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"]);
/** Below this share of the starting clock a player counts as being in time trouble. */
const TIME_TROUBLE = 0.15;
const NON_PAWN_VALUE: Record<string, number> = { q: 9, r: 5, b: 3, n: 3 };

/** Combined value of all queens, rooks and minor pieces on the board. */
function nonPawnMaterial(fen: string): number {
  let total = 0;
  for (const row of new Chess(fen).board()) for (const sq of row) if (sq) total += NON_PAWN_VALUE[sq.type] ?? 0;
  return total;
}

function phaseOf(fenBefore: string, moveNumber: number): Phase {
  if (moveNumber <= 10) return "opening";
  return nonPawnMaterial(fenBefore) <= 24 ? "endgame" : "middlegame";
}

/** Starting clock in seconds from a TimeControl header such as "180+2" or "600"; null for daily games. */
export function baseSeconds(timeControl: string | undefined): number | null {
  if (!timeControl || timeControl.includes("/")) return null;
  const base = Number(timeControl.split("+")[0]);
  return Number.isFinite(base) && base > 0 ? base : null;
}

/** Clock after each half-move, read from "[%clk h:mm:ss]" comments in the PGN (null where missing). */
export function clocksByMove(pgn: string, moves: GameMove[]): (number | null)[] {
  try {
    const chess = new Chess();
    chess.loadPgn(pgn);
    const byFen = new Map<string, number>();
    for (const { fen, comment } of chess.getComments()) {
      const m = /\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/.exec(comment);
      if (m) byFen.set(fen, Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
    }
    return moves.map((mv) => byFen.get(mv.fenAfter) ?? null);
  } catch {
    return moves.map(() => null);
  }
}

function buildCoachGame(src: ChessComGame, user: string, parsed: ParsedGame, evals: Parameters<typeof classifyGame>[1]): CoachGame {
  const analysis = classifyGame(parsed, evals, null);
  const isWhite = src.white.username.toLowerCase() === user;
  const color: Color = isWhite ? "w" : "b";
  const me = isWhite ? src.white : src.black;
  const opp = isWhite ? src.black : src.white;
  const result = me.result === "win" ? "win" : DRAW_RESULTS.has(me.result) ? "draw" : "loss";
  const clocks = clocksByMove(src.pgn, parsed.moves);
  const base = baseSeconds(parsed.headers.TimeControl);

  const moves: CoachMove[] = [];
  parsed.moves.forEach((m, i) => {
    if (m.color !== color) return;
    const a = analysis[i];
    const moveNumber = Math.floor(i / 2) + 1;
    let kind: ErrorKind | null = null;
    if (BAD.has(a.cls)) {
      try {
        kind = explainMove(parsed, evals, analysis, null, i).kind ?? "other";
      } catch {
        kind = "other";
      }
    }
    const clk = clocks[i];
    moves.push({
      ply: i + 1,
      moveNumber,
      san: m.san,
      cls: a.cls,
      winLoss: a.winLoss,
      phase: phaseOf(m.fenBefore, moveNumber),
      piece: new Chess(m.fenBefore).move(m.san).piece,
      kind,
      clockFrac: clk !== null && base ? clk / base : null,
    });
  });

  const chance = (cp: number) => (color === "w" ? winPercent(cp) : 100 - winPercent(cp)) / 100;
  return {
    source: src,
    userColor: color,
    opponent: opp.username,
    opponentRating: opp.rating,
    result,
    reason: me.result,
    moves,
    accuracy: summarise(parsed, analysis)[color].accuracy,
    maxChance: Math.max(...evals.map((e) => chance(e.cp))),
  };
}

const cache = new Map<string, CoachGame>();

export interface CoachProgress {
  game: number;
  games: number;
  done: number;
  total: number;
}

/** Analyse the given games (newest first). Finished games are remembered, so re-running is quick. */
export async function analyseForCoach(
  games: ChessComGame[],
  username: string,
  onProgress: (p: CoachProgress) => void,
  signal: AbortSignal,
): Promise<CoachGame[]> {
  const user = username.trim().toLowerCase();
  const out: CoachGame[] = [];
  for (let gi = 0; gi < games.length; gi++) {
    if (signal.aborted) throw new DOMException("aborted", "AbortError");
    const src = games[gi];
    const key = `${src.url}|${COACH_DEPTH}`;
    const hit = cache.get(key);
    if (hit) {
      out.push(hit);
      onProgress({ game: gi + 1, games: games.length, done: 1, total: 1 });
      continue;
    }
    let parsed: ParsedGame;
    try {
      parsed = parsePgn(src.pgn);
    } catch {
      continue;
    }
    if (parsed.moves.length < 10) continue; // aborted or very short games say nothing
    const evals = await analyseGame(
      parsed,
      COACH_DEPTH,
      (done, total) => onProgress({ game: gi + 1, games: games.length, done, total }),
      signal,
    );
    const cg = buildCoachGame(src, user, parsed, evals);
    cache.set(key, cg);
    out.push(cg);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------------------------------------------

export interface Leak {
  key: string;
  title: string;
  tip: string;
  /** Total win probability points lost to this kind of mistake. */
  cost: number;
  /** Share of all points lost to mistakes (0–1). */
  share: number;
  count: number;
  examples: { game: CoachGame; move: CoachMove }[];
}

export interface PhaseStat {
  phase: Phase;
  moves: number;
  bad: number;
  /** Inaccuracies and worse per 100 moves. */
  badPer100: number;
  avgLoss: number;
}

export interface Habit {
  title: string;
  text: string;
}

export interface CoachReport {
  /** A few plain sentences that put the main findings first. */
  summary: string[];
  games: number;
  moves: number;
  badMoves: number;
  blunders: number;
  wins: number;
  draws: number;
  losses: number;
  avgAccuracy: number;
  leaks: Leak[];
  phases: PhaseStat[];
  weakest: Phase | null;
  strongest: Phase | null;
  habits: Habit[];
  /** Games that were not won although the player had a winning position at some point. */
  blown: CoachGame[];
}

const LEAK_INFO: Record<string, { title: string; tip: string }> = {
  "hangs-piece": {
    title: "Leaving pieces hanging",
    tip: 'Before every move, check whether the piece you move, or a piece it was protecting, can now be captured for free. Ask yourself: "What does my opponent\'s last move attack?"',
  },
  "loses-material": {
    title: "Letting your opponent win material",
    tip: "Before you press the button, look at every capture your opponent has after your move, including captures on pieces that have no protection.",
  },
  "line-loss": {
    title: "Missing what happens a few moves later",
    tip: "Your move allows a short sequence that costs material. Look one move deeper: after your move, what is the opponent's best reply, and what do you do then?",
  },
  "allows-mate": {
    title: "Walking into checkmate",
    tip: "Check your king first. List the opponent's checks and forcing moves after your move, especially when your king has few escape squares.",
  },
  "ignored-threat": {
    title: "Ignoring your opponent's threats",
    tip: 'Make "What is my opponent threatening?" the first question on every move, before you think about your own plan.',
  },
  "trade-behind": {
    title: "Trading pieces when you are behind",
    tip: "When you are down material, trades usually help the player who is ahead. Keep pieces on the board and look for complications instead.",
  },
  "allows-check": {
    title: "Allowing strong checks",
    tip: "Look at your opponent's forcing moves (checks, captures, threats) before you move, so they cannot gain tempo against you.",
  },
  "allows-promotion": {
    title: "Letting pawns reach the last row",
    tip: "Watch your opponent's pawns that are close to the last row. Stop them early, or you will face a new queen.",
  },
  "missed-chance": {
    title: "Not punishing your opponent's mistakes",
    tip: "When your opponent makes a mistake, slow down. Look for checks, captures and threats first; the best reply is often the most forcing one.",
  },
  other: {
    title: "Other mistakes",
    tip: "These did not fit one of the patterns above. Some are small positional drops (pieces on passive squares, moves that give your opponent time), others are tactics the checks could not name. Open the examples and compare your move with the best one.",
  },
};

function leakKey(m: CoachMove): string {
  if (m.cls === "miss") return "missed-chance";
  if (m.kind === "misses-mate" || m.kind === "misses-capture") return "missed-chance";
  return m.kind ?? "other";
}

const PHASES: Phase[] = ["opening", "middlegame", "endgame"];
const MIN_PHASE_MOVES = 25;
const PIECE_NAME: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

const per100 = (n: number, of: number) => (of ? (n / of) * 100 : 0);

function habitsOf(games: CoachGame[], all: CoachMove[]): Habit[] {
  const habits: Habit[] = [];
  if (all.length < 60) return habits;

  // Time trouble: do the mistakes come when the clock is low?
  const timed = all.filter((m) => m.clockFrac !== null);
  const low = timed.filter((m) => (m.clockFrac as number) < TIME_TROUBLE);
  const normal = timed.filter((m) => (m.clockFrac as number) >= TIME_TROUBLE);
  if (low.length >= 15 && normal.length >= 30) {
    const lowRate = per100(low.filter((m) => BAD.has(m.cls)).length, low.length);
    const normalRate = per100(normal.filter((m) => BAD.has(m.cls)).length, normal.length);
    if (lowRate >= normalRate * 1.5 && lowRate - normalRate >= 8)
      habits.push({
        title: "You slip when the clock runs low",
        text: `With less than 15% of your time left, ${Math.round(lowRate)} of every 100 moves is a mistake, against ${Math.round(normalRate)} otherwise. Try to save time in the opening and play known moves faster, so you have more left for the critical moments.`,
      });
  }
  const timeLosses = games.filter((g) => g.result === "loss" && g.reason === "timeout").length;
  const losses = games.filter((g) => g.result === "loss").length;
  if (timeLosses >= 2 || (timeLosses >= 1 && losses > 0 && timeLosses / losses >= 0.3))
    habits.push({
      title: "You lose games on time",
      text: `${timeLosses} of your ${losses} losses in these games ended with your flag falling. Decide on a time budget per move and move on faster when a position has only one sensible plan.`,
    });

  // Tilt: does one serious mistake tend to be followed by another?
  let events = 0;
  let followed = 0;
  let windows = 0;
  let windowsWithBad = 0;
  for (const g of games) {
    const ms = g.moves;
    for (let j = 0; j < ms.length - 2; j++) {
      const next = [ms[j + 1], ms[j + 2]].some((m) => BAD.has(m.cls));
      windows++;
      if (next) windowsWithBad++;
      if (SERIOUS.has(ms[j].cls)) {
        events++;
        if (next) followed++;
      }
    }
  }
  if (events >= 6 && windows > 0) {
    const after = followed / events;
    const base = windowsWithBad / windows;
    if (after >= base * 1.4 && after - base >= 0.12)
      habits.push({
        title: "One mistake is often followed by another",
        text: `After a mistake or blunder you make another error within your next two moves ${Math.round(after * 100)}% of the time, against ${Math.round(base * 100)}% normally. After an error, take a breath, check the new position from scratch and do not rush to "fix" it.`,
      });
  }

  // Which piece is behind the most expensive mistakes?
  const byPiece = new Map<string, { cost: number; n: number }>();
  let total = 0;
  for (const m of all) {
    if (!BAD.has(m.cls)) continue;
    total += m.winLoss;
    const e = byPiece.get(m.piece) ?? { cost: 0, n: 0 };
    e.cost += m.winLoss;
    e.n++;
    byPiece.set(m.piece, e);
  }
  const top = [...byPiece.entries()].sort((a, b) => b[1].cost - a[1].cost)[0];
  if (top && total > 0 && top[1].n >= 4 && top[1].cost / total >= 0.4)
    habits.push({
      title: `Your ${PIECE_NAME[top[0]]} moves cost the most`,
      text: `${Math.round((top[1].cost / total) * 100)}% of the winning chances you lose to mistakes come from ${PIECE_NAME[top[0]]} moves (${top[1].n} of them). Slow down before moving it, and check what it leaves behind.`,
    });

  return habits;
}

function summaryOf(r: Omit<CoachReport, "summary">, games: CoachGame[]): string[] {
  const out: string[] = [];
  const nonWins = r.games - r.wins;
  if (r.blown.length >= 2 && nonWins > 0 && r.blown.length / nonWins >= 0.5)
    out.push(
      `In ${r.blown.length} of the ${nonWins} games you did not win, you had a winning position at some point. Turning those into wins is the fastest way to improve your results.`,
    );
  const mated = games.filter((g) => g.result === "loss" && g.reason === "checkmated").length;
  if (mated >= 2) out.push(`${mated} of your ${r.losses} losses ended in checkmate. Before every move, check your king and your opponent's checks.`);
  const [first, second] = r.leaks;
  if (first && second)
    out.push(
      `The costliest kinds of mistakes are "${first.title}" (${Math.round(first.share * 100)}% of your lost chances) and "${second.title}" (${Math.round(second.share * 100)}%).`,
    );
  else if (first) out.push(`The costliest kind of mistake is "${first.title}" (${Math.round(first.share * 100)}% of your lost chances).`);
  const opening = r.phases.find((p) => p.phase === "opening");
  if (opening && opening.moves >= 30 && opening.badPer100 >= 25)
    out.push(
      `You make an inaccuracy or worse in about ${Math.round(opening.badPer100)} of every 100 opening moves. Keep to a simple plan: develop your pieces, castle early, and do not move the same piece twice without a reason.`,
    );
  else if (r.weakest) out.push(`Most of your points are lost in the ${r.weakest}.`);
  return out;
}

export function buildCoachReport(games: CoachGame[]): CoachReport {
  const all = games.flatMap((g) => g.moves);
  const bad = all.filter((m) => BAD.has(m.cls));
  const totalCost = bad.reduce((n, m) => n + m.winLoss, 0);

  // Leaks, ranked by how much winning chance they cost.
  const groups = new Map<string, { game: CoachGame; move: CoachMove }[]>();
  for (const g of games)
    for (const m of g.moves) {
      if (!BAD.has(m.cls)) continue;
      const k = leakKey(m);
      groups.set(k, [...(groups.get(k) ?? []), { game: g, move: m }]);
    }
  const leaks: Leak[] = [...groups.entries()]
    .map(([key, items]) => {
      const cost = items.reduce((n, x) => n + x.move.winLoss, 0);
      return {
        key,
        title: (LEAK_INFO[key] ?? LEAK_INFO.other).title,
        tip: (LEAK_INFO[key] ?? LEAK_INFO.other).tip,
        cost,
        share: totalCost ? cost / totalCost : 0,
        count: items.length,
        examples: [...items].sort((a, b) => b.move.winLoss - a.move.winLoss).slice(0, 3),
      };
    })
    .filter((l) => l.count >= 2)
    .sort((a, b) => b.cost - a.cost)
    .slice(0, 5);

  // Phases.
  const phases: PhaseStat[] = PHASES.map((phase) => {
    const ms = all.filter((m) => m.phase === phase);
    const badN = ms.filter((m) => BAD.has(m.cls)).length;
    return {
      phase,
      moves: ms.length,
      bad: badN,
      badPer100: per100(badN, ms.length),
      avgLoss: ms.length ? ms.reduce((n, m) => n + m.winLoss, 0) / ms.length : 0,
    };
  });
  const rated = phases.filter((p) => p.moves >= MIN_PHASE_MOVES);
  const weakest = rated.length >= 2 ? [...rated].sort((a, b) => b.avgLoss - a.avgLoss)[0].phase : null;
  const strongest = rated.length >= 2 ? [...rated].sort((a, b) => a.avgLoss - b.avgLoss)[0].phase : null;

  const base: Omit<CoachReport, "summary"> = {
    games: games.length,
    moves: all.length,
    badMoves: bad.length,
    blunders: all.filter((m) => m.cls === "blunder").length,
    wins: games.filter((g) => g.result === "win").length,
    draws: games.filter((g) => g.result === "draw").length,
    losses: games.filter((g) => g.result === "loss").length,
    avgAccuracy: games.length ? games.reduce((n, g) => n + g.accuracy, 0) / games.length : 0,
    leaks,
    phases,
    weakest: weakest === strongest ? null : weakest,
    strongest: weakest === strongest ? null : strongest,
    habits: habitsOf(games, all),
    blown: games.filter((g) => g.result !== "win" && g.maxChance >= 0.85),
  };
  return { ...base, summary: summaryOf(base, games) };
}
