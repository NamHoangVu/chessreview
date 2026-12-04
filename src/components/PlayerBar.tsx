const GLYPH: Record<string, string> = {
  q: "♛",
  r: "♜",
  b: "♝",
  n: "♞",
  p: "♟",
};

/** Player name, rating, captured-piece icons and material lead — shown above/below the board, like chess.com. */
export default function PlayerBar({
  name,
  rating,
  advantage,
  captured,
}: {
  name: string;
  rating: number | null;
  /** Material lead in pawns for this player; only shown when positive. */
  advantage: number;
  /** Enemy pieces this player has captured, ordered by value (queen first). */
  captured: { type: string; color: "w" | "b" }[];
}) {
  return (
    <div className="space-y-0.5 px-1 text-sm">
      <p className="truncate text-zinc-200">
        {name}
        {rating !== null && <span className="text-zinc-500"> ({rating})</span>}
      </p>
      {/* Always rendered with a fixed height so the board does not shift when pieces are captured. */}
      <div className="flex h-4 items-center">
        {captured.length > 0 && (
          <>
            {captured.map((c, i) => (
              <span
                key={i}
                className={c.color === "w" ? "text-zinc-100" : "text-zinc-500"}
                style={{
                  fontSize: "1.15rem",
                  lineHeight: 1,
                  marginLeft:
                    i === 0 || c.type !== captured[i - 1].type
                      ? "0.1rem"
                      : "-0.5rem",
                }}
              >
                {GLYPH[c.type]}
              </span>
            ))}
            {advantage > 0 && (
              <span className="ml-1 font-mono font-medium text-emerald-400">
                +{advantage}
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
