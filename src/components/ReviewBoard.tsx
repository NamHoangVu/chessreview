"use client";

import { Chessboard } from "react-chessboard";
import type { ParsedGame } from "@/types";

interface Props {
  game: ParsedGame;
  /** 0 = start position, i = after move i (1-based). */
  ply: number;
  flipped: boolean;
  bestUci?: string | null;
}

export default function ReviewBoard({ game, ply, flipped, bestUci }: Props) {
  const fen = ply === 0 ? game.startFen : game.moves[ply - 1].fenAfter;
  const last = ply > 0 ? game.moves[ply - 1].uci : null;

  const squareStyles: Record<string, React.CSSProperties> = {};
  if (last) {
    const hl = { backgroundColor: "rgba(250, 204, 21, 0.35)" };
    squareStyles[last.slice(0, 2)] = hl;
    squareStyles[last.slice(2, 4)] = hl;
  }

  const arrows =
    bestUci && bestUci.length >= 4
      ? [
          {
            startSquare: bestUci.slice(0, 2),
            endSquare: bestUci.slice(2, 4),
            color: "rgba(34, 197, 94, 0.85)",
          },
        ]
      : [];

  return (
    <div className="w-full max-w-[640px] mx-auto">
      <Chessboard
        options={{
          id: "review-board",
          position: fen,
          boardOrientation: flipped ? "black" : "white",
          allowDragging: false,
          squareStyles,
          arrows,
          allowDrawingArrows: false,
          darkSquareStyle: { backgroundColor: "#6b8e6b" },
          lightSquareStyle: { backgroundColor: "#e8edd8" },
        }}
      />
    </div>
  );
}
