import type { MoveClass } from "@/types";
import { classLabel } from "@/lib/i18n";

/** Round text badges: a colour and a short symbol per class. */
export const classStyle: Record<MoveClass, { color: string; glyph: string }> = {
  brilliant: { color: "#1bada6", glyph: "!!" },
  great: { color: "#5c8bb0", glyph: "!" },
  best: { color: "#81b64c", glyph: "★" },
  excellent: { color: "#96bc4b", glyph: "✓" },
  good: { color: "#a3b27d", glyph: "✓" },
  book: { color: "#a88865", glyph: "≡" },
  inaccuracy: { color: "#f7c631", glyph: "?!" },
  mistake: { color: "#e58f2a", glyph: "?" },
  miss: { color: "#ff7769", glyph: "✕" },
  blunder: { color: "#ca3431", glyph: "??" },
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
