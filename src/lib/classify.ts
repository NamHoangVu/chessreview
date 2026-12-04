import { Chess, type Square } from "chess.js";
import type { Color, MoveAnalysis, MoveClass, ParsedGame, PositionEval } from "@/types";

/** Win probability (0–100) for White from centipawns (Lichess logistic model). */
export function winPercent(cp: number): number {
  const c = Math.max(-1000, Math.min(1000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

/** Accuracy (0–100) of a single move from the win% drop (Lichess formula). */
export function moveAccuracy(winLoss: number): number {
  const a = 103.1668 * Math.exp(-0.04354 * winLoss) - 3.1669;
  return Math.max(0, Math.min(100, a + 1)); // +1 uncertainty bonus, like Lichess
}

const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * Net material the mover gives up by moving to `to`, assuming the opponent
 * captures it there and the mover recaptures if possible. Only the moved piece
 * is considered, which is enough for the "piece sacrifice" definition.
 */
function sacrificeValue(fenAfter: string, to: Square, movedPiece: string, gain: number): number {
  const pieceVal = PIECE_VALUE[movedPiece] ?? 0;
  if (pieceVal < 3) return 0; // pawn moves and king moves are never "sacrifices"
  const board = new Chess(fenAfter);
  const captures = board.moves({ verbose: true }).filter((m) => m.to === to && m.captured);
  let worst = 0;
  for (const cap of captures) {
    const after = new Chess(fenAfter);
    after.move(cap.san);
    const recapture = after.moves({ verbose: true }).some((m) => m.to === to && m.captured);
    const lost = recapture ? pieceVal - (PIECE_VALUE[cap.piece] ?? 0) : pieceVal;
    worst = Math.max(worst, lost - gain);
  }
  return worst;
}

/** Expected points (0–1) for `color` from White's win percentage. */
const expected = (whiteWinPct: number, color: Color) => (color === "w" ? whiteWinPct : 100 - whiteWinPct) / 100;

/**
 * Loss limits in expected points (win probability, 0–1), following the categories Chess.com describes publicly:
 * Best = the engine's top move, Excellent up to 0.02, Good up to 0.05, Inaccuracy up to 0.10,
 * Mistake up to 0.20, Blunder above that.
 * Our expected points come from the Lichess win% curve and are not rating-dependent, so numbers differ a little.
 */
export const LOSS_LIMITS = { best: 0.003, excellent: 0.02, good: 0.05, inaccuracy: 0.1, mistake: 0.2 } as const;

/** A "Great" move: the next-best alternative must be at least this much worse (the move is close to the only good one). */
const GREAT_GAP = 0.2;
/** Centipawn drop (about a minor piece / a rook) that downgrades an otherwise "best/excellent" move that was not the engine's choice. */
const SATURATED_CP_LOSS_GOOD = 300;
const SATURATED_CP_LOSS_INACCURACY = 700;
/** The opponent's previous move must have lost at least this much (win% points) for a weak reply to count as a Miss. */
const MISS_OPPONENT_LOSS = 10;

/**
 * Classify every move of the game.
 *
 * Besides the loss-based classes there are four special ones (Chess.com's exact algorithm is not public,
 * so these are approximations of the published descriptions):
 *  - Brilliant: a good piece sacrifice (best or nearly best, and not from an already winning or lost position)
 *  - Great: the only good move – the engine's second choice is much worse
 *  - Miss: the opponent just made a mistake and this move fails to take advantage of it
 *  - Book: the move stays in known opening theory
 */
export function classifyGame(game: ParsedGame, evals: PositionEval[], book: (string | null)[] | null = null): MoveAnalysis[] {
  const out: MoveAnalysis[] = [];
  game.moves.forEach((move, i) => {
    const before = evals[i];
    const after = evals[i + 1];
    const wBefore = winPercent(before.cp);
    const wAfter = winPercent(after.cp);
    const sign = move.color === "w" ? 1 : -1;
    const winLoss = Math.max(0, sign * (wBefore - wAfter));
    const cpLoss = Math.max(0, sign * (before.cp - after.cp));
    const loss = winLoss / 100;
    const moverBefore = expected(wBefore, move.color);
    const moverAfter = expected(wAfter, move.color);

    let cls: MoveClass;
    if (before.bestUci === move.uci || loss < LOSS_LIMITS.best) cls = "best";
    else if (loss <= LOSS_LIMITS.excellent) cls = "excellent";
    else if (loss <= LOSS_LIMITS.good) cls = "good";
    else if (loss <= LOSS_LIMITS.inaccuracy) cls = "inaccuracy";
    else if (loss <= LOSS_LIMITS.mistake) cls = "mistake";
    else cls = "blunder";

    // When one side is already winning big the win% curve is flat, so a move that throws away a lot of
    // material (a queen, a rook, ...) can still look "best". Use the raw evaluation drop for that case.
    if ((cls === "best" || cls === "excellent") && before.bestUci !== move.uci) {
      if (cpLoss >= SATURATED_CP_LOSS_INACCURACY) cls = "inaccuracy";
      else if (cpLoss >= SATURATED_CP_LOSS_GOOD) cls = "good";
    }

    // Miss: the opponent erred, we were clearly better, and this move gives much of it back
    // (a blunder that leaves us worse stays a Blunder).
    const prev = out[i - 1];
    if (
      prev &&
      prev.winLoss >= MISS_OPPONENT_LOSS &&
      moverBefore >= 0.55 &&
      (cls === "inaccuracy" || cls === "mistake" || cls === "blunder")
    ) {
      if (cls !== "blunder" || moverAfter >= 0.5) cls = "miss";
    }

    if (cls === "best" || cls === "excellent") {
      let special: MoveClass | null = null;

      // Brilliant: a piece sacrifice that still works; not when already winning big or when the position is lost.
      if (moverBefore < 0.9 && moverAfter > 0.4 && !move.uci.endsWith("q")) {
        const played = new Chess(move.fenBefore).move(move.san);
        const gain = played.captured ? PIECE_VALUE[played.captured] : 0;
        if (sacrificeValue(move.fenAfter, played.to, played.piece, gain) >= 2) special = "brilliant";
      }

      // Great: the engine's second choice is much worse, so this was close to the only good move.
      if (!special && before.multi && before.multi.second !== null && moverAfter >= 0.3) {
        const top = expected(winPercent(before.multi.top), move.color);
        const second = expected(winPercent(before.multi.second), move.color);
        if (top - second >= GREAT_GAP) special = "great";
      }
      if (special) cls = special;
    }

    // Book: still inside known opening theory (only for moves that were not mistakes).
    const inBook = !!book?.[i + 1];
    if (inBook && (cls === "best" || cls === "excellent" || cls === "good" || cls === "brilliant" || cls === "great")) cls = "book";

    out.push({ cls, winLoss, cpLoss });
  });
  return out;
}

export interface PlayerSummary {
  accuracy: number;
  counts: Record<MoveClass, number>;
  /** Average centipawn loss per move (each move capped at 1000). */
  acpl: number;
  /** Rough estimate of the playing level in this game (null if too few moves). */
  estimatedElo: number | null;
}

/** A single move can cost at most this many centipawns in the average (so one blown mate doesn't dominate). */
const CP_LOSS_CAP = 1000;
/** Too few moves make the estimate meaningless. */
const MIN_MOVES_FOR_ESTIMATE = 8;

/**
 * Rough playing-level estimate from average centipawn loss: elo = 3100 * exp(-0.01 * acpl).
 * This is a simple public rule of thumb, NOT calibrated on our data and NOT any site's official
 * "game rating". It is only meant as a ballpark (rounded to the nearest 50).
 */
export function estimateElo(acpl: number): number {
  const raw = 3100 * Math.exp(-0.01 * acpl);
  return Math.max(100, Math.min(3100, Math.round(raw / 50) * 50));
}

export const CLASS_ORDER: MoveClass[] = [
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "book",
  "inaccuracy",
  "mistake",
  "miss",
  "blunder",
];

const emptyCounts = (): Record<MoveClass, number> =>
  Object.fromEntries(CLASS_ORDER.map((c) => [c, 0])) as Record<MoveClass, number>;

/** Per-player accuracy (mean of arithmetic and harmonic mean) and move counts. */
export function summarise(game: ParsedGame, analysis: MoveAnalysis[]): Record<Color, PlayerSummary> {
  const out: Record<Color, PlayerSummary> = {
    w: { accuracy: 100, counts: emptyCounts(), acpl: 0, estimatedElo: null },
    b: { accuracy: 100, counts: emptyCounts(), acpl: 0, estimatedElo: null },
  };
  for (const color of ["w", "b"] as const) {
    const accs: number[] = [];
    const losses: number[] = [];
    game.moves.forEach((m, i) => {
      if (m.color !== color) return;
      out[color].counts[analysis[i].cls]++;
      accs.push(moveAccuracy(analysis[i].winLoss));
      losses.push(Math.min(analysis[i].cpLoss, CP_LOSS_CAP));
    });
    if (losses.length) {
      out[color].acpl = losses.reduce((a, b) => a + b, 0) / losses.length;
      if (losses.length >= MIN_MOVES_FOR_ESTIMATE) out[color].estimatedElo = estimateElo(out[color].acpl);
    }
    if (accs.length) {
      const mean = accs.reduce((a, b) => a + b, 0) / accs.length;
      const harmonic = accs.length / accs.reduce((a, b) => a + 1 / Math.max(b, 0.01), 0);
      out[color].accuracy = (mean + harmonic) / 2;
    }
  }
  return out;
}
