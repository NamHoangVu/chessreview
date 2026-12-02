import type { MoveClass } from "@/types";
import { classLabel } from "@/lib/i18n";

/** Original badge set: colour + glyph per class (not derived from any other site's icons). */
export const classStyle: Record<MoveClass, { color: string; glyph: string }> = {
  brilliant: { color: "#3b82f6", glyph: "!" },
  best: { color: "#22c55e", glyph: "★" },
  good: { color: "#22c55e", glyph: "✓" },
  inaccuracy: { color: "#f59e0b", glyph: "?" },
  mistake: { color: "#ef4444", glyph: "✕" },
  blunder: { color: "#b91c1c", glyph: "??" },
};

export default function ClassBadge({ cls, size = 18 }: { cls: MoveClass; size?: number }) {
  const s = classStyle[cls];
  return (
    <span
      title={classLabel[cls]}
      aria-label={classLabel[cls]}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold leading-none text-black"
      style={{ backgroundColor: s.color, width: size, height: size, fontSize: size * (s.glyph.length > 1 ? 0.44 : 0.62) }}
    >
      {s.glyph}
    </span>
  );
}
