import { Chess } from "chess.js";
import { MATE_CP, StockfishClient } from "@/lib/engine/stockfishClient";
import { winPercent } from "@/lib/classify";
import type { ParsedGame, PositionEval } from "@/types";

/** Depth of the extra search that looks for the second-best move (cheap, and only used for a few positions). */
const ONLY_MOVE_DEPTH = 12;

/** Evaluation for a finished game position (checkmate / stalemate / draw). */
function terminalEval(fen: string): PositionEval | null {
  const c = new Chess(fen);
  if (c.isCheckmate()) {
    // Side to move is mated.
    const whiteMated = c.turn() === "w";
    return { cp: whiteMated ? -MATE_CP : MATE_CP, mate: 0, bestUci: null, depth: 0 };
  }
  if (c.isDraw() || c.isStalemate()) return { cp: 0, mate: null, bestUci: null, depth: 0 };
  return null;
}

/**
 * When the engine's top move was played in a balanced position, also find the second-best move's score.
 * If it is much worse, the move was close to the only good one (a "Great" move).
 */
async function withOnlyMoveCheck(
  engine: StockfishClient,
  game: ParsedGame,
  fen: string,
  index: number,
  ev: PositionEval,
  depth: number,
): Promise<PositionEval> {
  const move = game.moves[index];
  if (!move || ev.bestUci !== move.uci) return ev;
  const moverExp = (move.color === "w" ? winPercent(ev.cp) : 100 - winPercent(ev.cp)) / 100;
  if (moverExp < 0.25 || moverExp > 0.97) return ev;
  if (new Chess(fen).moves().length < 2) return ev;
  const multi = await engine.analyse(fen, Math.min(depth, ONLY_MOVE_DEPTH), 2);
  return { ...ev, multi: multi.multi };
}

/**
 * Analyse every position of the game (start + after each move).
 * Returns evals[i] for position i (0 = start position).
 */
export async function analyseGame(
  game: ParsedGame,
  depth: number,
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal,
): Promise<PositionEval[]> {
  const fens = [game.startFen, ...game.moves.map((m) => m.fenAfter)];
  const engine = new StockfishClient();
  const evals: PositionEval[] = [];
  const abort = () => engine.terminate();
  signal.addEventListener("abort", abort);
  try {
    onProgress(0, fens.length);
    for (let i = 0; i < fens.length; i++) {
      if (signal.aborted) throw new DOMException("aborted", "AbortError");
      let ev = terminalEval(fens[i]) ?? (await engine.analyse(fens[i], depth));
      ev = await withOnlyMoveCheck(engine, game, fens[i], i, ev, depth);
      evals.push(ev);
      onProgress(i + 1, fens.length);
    }
    return evals;
  } finally {
    signal.removeEventListener("abort", abort);
    engine.terminate();
  }
}
