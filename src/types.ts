export type MoveClass =
  | "brilliant"
  | "great"
  | "best"
  | "excellent"
  | "good"
  | "book"
  | "inaccuracy"
  | "mistake"
  | "miss"
  | "blunder";

export type Color = "w" | "b";

/** One half-move of the game. positions[i+1] is the position after moves[i]. */
export interface GameMove {
  san: string;
  uci: string;
  color: Color;
  /** FEN before the move. */
  fenBefore: string;
  /** FEN after the move. */
  fenAfter: string;
}

export interface ParsedGame {
  headers: Record<string, string>;
  moves: GameMove[];
  startFen: string;
}

/** Engine result for a single position, from White's point of view. */
export interface PositionEval {
  /** Centipawns from White's perspective (mate mapped to large values). */
  cp: number;
  /** Mate distance if forced mate (positive = White mates), else null. */
  mate: number | null;
  /** Best move in UCI for the side to move in this position. */
  bestUci: string | null;
  /** Engine's best line (UCI moves) starting with the best move. */
  pv?: string[];
  /**
   * Only set when the engine's choice was played in a balanced position: the top move's score and the
   * second-best move's score (White's view, from a quick MultiPV 2 search). Used to find "only moves".
   */
  multi?: { top: number; second: number | null };
  depth: number;
}

export interface MoveAnalysis {
  cls: MoveClass;
  /** Win-probability points lost by the mover (0–100). */
  winLoss: number;
  /** Centipawns lost by the mover (>= 0). */
  cpLoss: number;
}
