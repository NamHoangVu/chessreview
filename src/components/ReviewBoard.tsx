"use client";

import { useEffect, useState } from "react";
import { Chess } from "chess.js";
import { Chessboard } from "react-chessboard";
import type { PieceDropHandlerArgs } from "react-chessboard";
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
  /** Opponent's threatened reply to the move just played; shown as a red arrow. */
  threatUci?: string | null;
  preview?: BestMovePreview | null;
  /** Class of the move that was just played; shown as a badge on the square the piece moved to. */
  badgeClass?: MoveClass | null;
}

const HIGHLIGHT = { backgroundColor: "rgba(250, 204, 21, 0.35)" };

/** #rrggbb -> rgba(...) with the given opacity. */
function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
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
        fontSize: s.glyph.length > 1 ? "2.3cqw" : "3.2cqw",
        // Centered on the corner where this square meets its neighbours, so it just perches on
        // the edge instead of sitting on top of the piece artwork underneath.
        transform: "translate(-50%, -50%)",
        backgroundColor: s.color,
        boxShadow: "0 1px 4px rgba(0,0,0,0.6), 0 0 0 0.35cqw rgba(0,0,0,0.25)",
      }}
    >
      {s.glyph}
    </span>
  );
}

export default function ReviewBoard({ game, ply, flipped, bestUci, threatUci, preview, badgeClass }: Props) {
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

  // Freely moving pieces around on the current position, like chess.com's analysis board.
  // Any navigation (a different ply, or starting/leaving a best-move preview) drops it and
  // goes back to the real game. Reset during render (not an effect) so it takes effect in the
  // same render as the navigation, with no stale frame in between.
  const [sandboxFen, setSandboxFen] = useState<string | null>(null);
  const sandboxKey = `${ply}|${previewKey}`;
  const [shownSandboxKey, setShownSandboxKey] = useState(sandboxKey);
  if (shownSandboxKey !== sandboxKey) {
    setShownSandboxKey(sandboxKey);
    setSandboxFen(null);
  }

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

  const sandboxing = sandboxFen !== null;
  if (sandboxing) {
    fen = sandboxFen;
    last = null;
    badge = null;
  }

  const squareStyles: Record<string, React.CSSProperties> = {};
  // The squares the piece moved from and to are tinted in the colour of the move's class
  // (green for good moves, yellow/orange for slips, red for blunders); the target square is stronger.
  if (last) {
    const tint = badge ? classStyle[badge.cls].color : null;
    squareStyles[last.slice(0, 2)] = tint ? { backgroundColor: withAlpha(tint, 0.38) } : HIGHLIGHT;
    squareStyles[last.slice(2, 4)] = tint ? { backgroundColor: withAlpha(tint, 0.62) } : HIGHLIGHT;
  }

  // The parent decides which arrow to show, one at a time so they never overlap:
  //  - green: the move that should have been played instead
  //  - red: the opponent's threat, i.e. their best reply to the move that was played
  // No arrows once the user has moved a piece themselves.
  const arrowFor = (uci: string, color: string) => ({ startSquare: uci.slice(0, 2), endSquare: uci.slice(2, 4), color });
  const arrows = [];
  if (!sandboxing) {
    if (threatUci && threatUci.length >= 4) arrows.push(arrowFor(threatUci, "rgba(239, 68, 68, 0.8)"));
    if (bestUci && bestUci.length >= 4) arrows.push(arrowFor(bestUci, "rgba(34, 197, 94, 0.9)"));
  }

  // Lets the user drag pieces around freely to explore, the same as the real game's move rules
  // (chess.js still enforces whose turn it is, legal moves, etc). Promotions always go to a queen.
  function onPieceDrop({ sourceSquare, targetSquare }: PieceDropHandlerArgs): boolean {
    if (preview || !targetSquare) return false;
    try {
      const chess = new Chess(fen);
      const move = chess.move({ from: sourceSquare, to: targetSquare, promotion: "q" });
      if (!move) return false;
      setSandboxFen(chess.fen());
      return true;
    } catch {
      return false;
    }
  }

  return (
    <div className="relative mx-auto w-full max-w-[640px] lg:max-w-none" style={{ containerType: "inline-size" }}>
      <Chessboard
        options={{
          id: "review-board",
          position: fen,
          boardOrientation: flipped ? "black" : "white",
          allowDragging: !preview,
          onPieceDrop,
          squareStyles,
          arrows,
          allowDrawingArrows: false,
          darkSquareStyle: { backgroundColor: "#6b8e6b" },
          lightSquareStyle: { backgroundColor: "#e8edd8" },
        }}
      />
      {badge && <SquareBadge square={badge.square} cls={badge.cls} flipped={flipped} />}
      {sandboxing && (
        <p className="flex items-center justify-center gap-2 pt-1 text-center text-xs text-zinc-500">
          Exploring — use ← / → or select a move to return to the game.
          <button
            className="rounded bg-zinc-800 px-2 py-0.5 font-medium text-zinc-200 hover:bg-zinc-700"
            onClick={() => setSandboxFen(null)}
          >
            Return to game
          </button>
        </p>
      )}
    </div>
  );
}
