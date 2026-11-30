"use client";

import { useEffect, useState } from "react";
import { Chessboard } from "react-chessboard";
import type { MoveClass, ParsedGame } from "@/types";
import { classLabel } from "@/lib/i18n";
import { classStyle } from "./ClassBadge";

/** "What if the best move had been played instead" – shown in place of the real game position. */
export interface BestMovePreview {
  /** Position before the move that was actually played. */
  fenBefore: string;
  /** Position after the engine's best move was played from `fenBefore`. */
  fenAfter: string;
  /** The best move in UCI. */
  uci: string;
}

interface Props {
  game: ParsedGame;
  /** 0 = start position, i = after move i (1-based). */
  ply: number;
  flipped: boolean;
  bestUci?: string | null;
  preview?: BestMovePreview | null;
  /** Class of the move that was just played; shown as a badge on the square the piece moved to. */
  badgeClass?: MoveClass | null;
}

const HIGHLIGHT = { backgroundColor: "rgba(250, 204, 21, 0.35)" };
const PREVIEW_DELAY_MS = 450;
const FILES = "abcdefgh";

/**
 * Small badge in the top-right corner of a square (like the marks on a move's destination square).
 * Sized relative to the board width, so it scales with the board.
 */
function SquareBadge({ square, cls, flipped }: { square: string; cls: MoveClass; flipped: boolean }) {
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]);
  if (file < 0 || !(rank >= 1 && rank <= 8)) return null;
  const col = flipped ? 7 - file : file;
  const row = flipped ? rank - 1 : 8 - rank;
  const s = classStyle[cls];
  return (
    <span
      title={classLabel[cls]}
      aria-label={classLabel[cls]}
      className="pointer-events-none absolute z-10 flex items-center justify-center rounded-full font-bold leading-none text-black"
      style={{
        left: `${(col + 1) * 12.5}%`,
        top: `${row * 12.5}%`,
        width: "5.2cqw",
        height: "5.2cqw",
        fontSize: "3.2cqw",
        transform: "translate(-72%, -28%)",
        backgroundColor: s.color,
        boxShadow: "0 1px 4px rgba(0,0,0,0.6), 0 0 0 0.35cqw rgba(0,0,0,0.25)",
      }}
    >
      {s.glyph}
    </span>
  );
}

export default function ReviewBoard({ game, ply, flipped, bestUci, preview, badgeClass }: Props) {
  // A preview first takes the played move back, then plays the best move, so the piece visibly moves.
  const [stage, setStage] = useState<"before" | "after">("before");
  const previewKey = preview ? `${preview.fenBefore}|${preview.uci}` : null;
  useEffect(() => {
    if (!previewKey) return;
    const id = setTimeout(() => setStage("after"), PREVIEW_DELAY_MS);
    return () => {
      clearTimeout(id);
      setStage("before");
    };
  }, [previewKey]);

  let fen = ply === 0 ? game.startFen : game.moves[ply - 1].fenAfter;
  let last: string | null = ply > 0 ? game.moves[ply - 1].uci : null;
  let badge: { square: string; cls: MoveClass } | null =
    ply > 0 && badgeClass ? { square: game.moves[ply - 1].uci.slice(2, 4), cls: badgeClass } : null;
  if (preview) {
    fen = stage === "before" ? preview.fenBefore : preview.fenAfter;
    last = stage === "before" ? null : preview.uci;
    // The best move gets the "Best" badge once it has been played on the board.
    badge = stage === "after" ? { square: preview.uci.slice(2, 4), cls: "best" } : null;
  }

  const squareStyles: Record<string, React.CSSProperties> = {};
  if (last) {
    squareStyles[last.slice(0, 2)] = HIGHLIGHT;
    squareStyles[last.slice(2, 4)] = HIGHLIGHT;
  }

  const arrows =
    !preview && bestUci && bestUci.length >= 4
      ? [
          {
            startSquare: bestUci.slice(0, 2),
            endSquare: bestUci.slice(2, 4),
            color: "rgba(34, 197, 94, 0.85)",
          },
        ]
      : [];

  return (
    <div className="relative mx-auto w-full max-w-[640px] lg:max-w-none" style={{ containerType: "inline-size" }}>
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
      {badge && <SquareBadge square={badge.square} cls={badge.cls} flipped={flipped} />}
    </div>
  );
}
