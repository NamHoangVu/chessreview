import type { MoveClass } from "@/types";
import { classLabel } from "@/lib/i18n";

/** Original badge set: colour + glyph per class (not derived from any other site's icons). */
export const classStyle: Record<MoveClass, { color: string; glyph: string }> = {
  brilliant: { color: "#22d3ee", glyph: "✦" },
  best: { color: "#22c55e", glyph: "◆" },
  good: { color: "#84cc16", glyph: "✓" },
  inaccuracy: { color: "#eab308", glyph: "~" },
  mistake: { color: "#f97316", glyph: "✕" },
  blunder: { color: "#ef4444", glyph: "‼" },
};

export default function ClassBadge({ cls, size = 18 }: { cls: MoveClass; size?: number }) {
  const s = classStyle[cls];
  return (
    <span
      title={classLabel[cls]}
      aria-label={classLabel[cls]}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold leading-none text-black"
      style={{ backgroundColor: s.color, width: size, height: size, fontSize: size * 0.62 }}
    >
      {s.glyph}
    </span>
  );
}
