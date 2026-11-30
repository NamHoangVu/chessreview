import { winPercent } from "@/lib/classify";
import { t } from "@/lib/i18n";
import type { PositionEval } from "@/types";

/** Text shown in the bar: "+1.4" / "-0.3" for centipawns (White's view), "M3" for forced mate. */
function barLabel(e: PositionEval): string {
  if (e.mate !== null && e.mate !== 0) return `M${Math.abs(e.mate)}`;
  if (e.mate === 0) return "#";
  const pawns = e.cp / 100;
  return `${pawns > 0 ? "+" : ""}${Math.abs(pawns) >= 10 ? pawns.toFixed(0) : pawns.toFixed(1)}`;
}

/**
 * Vertical evaluation bar next to the board (shows who is ahead, "momentum").
 * The light part is White's share of the winning chances; it sits at the bottom when White is at the
 * bottom of the board and at the top when the board is flipped.
 */
export default function EvalBar({ evalNow, flipped }: { evalNow: PositionEval | null; flipped: boolean }) {
  // White's share (0..100). Forced mate fills the whole bar.
  let whiteShare = 50;
  if (evalNow) {
    if (evalNow.mate !== null && evalNow.mate !== 0) whiteShare = evalNow.mate > 0 ? 100 : 0;
    else whiteShare = winPercent(evalNow.cp);
  }
  const whiteAhead = whiteShare >= 50;
  // The label sits at the end of the bar that belongs to the leading side.
  const whiteAtBottom = !flipped;
  const labelAtBottom = whiteAhead === whiteAtBottom;

  return (
    <div
      className="relative w-7 shrink-0 self-stretch overflow-hidden rounded bg-zinc-700"
      role="img"
      aria-label={evalNow ? `${t.evaluation}: ${barLabel(evalNow)}` : t.evaluation}
    >
      <div
        data-testid="eval-bar-white"
        className={`absolute inset-x-0 bg-zinc-100 transition-[height] duration-300 ease-out ${whiteAtBottom ? "bottom-0" : "top-0"}`}
        style={{ height: `${whiteShare}%` }}
      />
      {/* Middle mark: equal chances. */}
      <div className="absolute inset-x-0 top-1/2 h-px bg-zinc-500/70" />
      {evalNow && (
        <span
          className={`absolute inset-x-0 px-0.5 text-center font-mono text-[10px] font-semibold leading-none tracking-tighter ${
            labelAtBottom ? "bottom-1" : "top-1"
          } ${whiteAhead ? "text-zinc-800" : "text-zinc-100"}`}
        >
          {barLabel(evalNow)}
        </span>
      )}
    </div>
  );
}
