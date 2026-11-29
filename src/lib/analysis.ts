import { Chess } from "chess.js";
import { MATE_CP, StockfishClient } from "@/lib/engine/stockfishClient";
import type { ParsedGame, PositionEval } from "@/types";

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
      evals.push(terminalEval(fens[i]) ?? (await engine.analyse(fens[i], depth)));
      onProgress(i + 1, fens.length);
    }
    return evals;
  } finally {
    signal.removeEventListener("abort", abort);
    engine.terminate();
  }
}
