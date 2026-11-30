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

/** Thresholds are win-probability points lost by the mover. */
const THRESHOLDS = { best: 1, good: 5, inaccuracy: 10, mistake: 20 } as const;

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

/** Classify every move of the game. */
export function classifyGame(game: ParsedGame, evals: PositionEval[]): MoveAnalysis[] {
  return game.moves.map((move, i) => {
    const before = evals[i];
    const after = evals[i + 1];
    const wBefore = winPercent(before.cp);
    const wAfter = winPercent(after.cp);
    const sign = move.color === "w" ? 1 : -1;
    const winLoss = Math.max(0, sign * (wBefore - wAfter));
    const cpLoss = Math.max(0, sign * (before.cp - after.cp));

    let cls: MoveClass;
    const isEngineMove = before.bestUci === move.uci;
    if (isEngineMove || winLoss < THRESHOLDS.best) cls = "best";
    else if (winLoss < THRESHOLDS.good) cls = "good";
    else if (winLoss < THRESHOLDS.inaccuracy) cls = "inaccuracy";
    else if (winLoss < THRESHOLDS.mistake) cls = "mistake";
    else cls = "blunder";

    if (cls === "best" && winLoss < 2) {
      const moverWinAfter = move.color === "w" ? wAfter : 100 - wAfter;
      const moverWinBefore = move.color === "w" ? wBefore : 100 - wBefore;
      // Not brilliant if already winning big or if the position is lost anyway.
      if (moverWinBefore < 90 && moverWinAfter > 40 && !move.uci.endsWith("q")) {
        const board = new Chess(move.fenBefore);
        const played = board.move(move.san);
        const gain = played.captured ? PIECE_VALUE[played.captured] : 0;
        if (sacrificeValue(move.fenAfter, played.to, played.piece, gain) >= 2) cls = "brilliant";
      }
    }
    return { cls, winLoss, cpLoss };
  });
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

const emptyCounts = (): Record<MoveClass, number> => ({
  brilliant: 0,
  best: 0,
  good: 0,
  inaccuracy: 0,
  mistake: 0,
  blunder: 0,
});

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
