import type { Color, MoveClass, ParsedGame } from "@/types";
import type { PlayerSummary } from "@/lib/classify";
import { classLabel, t } from "@/lib/i18n";
import ClassBadge from "./ClassBadge";

const ORDER: MoveClass[] = ["brilliant", "best", "good", "inaccuracy", "mistake", "blunder"];

interface Props {
  game: ParsedGame;
  summary: Record<Color, PlayerSummary>;
  opening: { eco: string; name: string } | null;
}

/** Rating of a player from the PGN headers (Chess.com writes WhiteElo / BlackElo). */
export function playerRating(game: ParsedGame, color: Color): number | null {
  const n = Number(game.headers[color === "w" ? "WhiteElo" : "BlackElo"]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export default function SummaryPanel({ game, summary, opening }: Props) {
  const name = (c: Color) => game.headers[c === "w" ? "White" : "Black"] ?? (c === "w" ? t.white : t.black);
  const hasRating = playerRating(game, "w") !== null || playerRating(game, "b") !== null;
  const hasEstimate = summary.w.estimatedElo !== null || summary.b.estimatedElo !== null;
  return (
    <div className="space-y-3 rounded-lg border border-zinc-800 p-3">
      {opening && (
        <p className="text-sm">
          <span className="text-zinc-400">{t.opening}: </span>
          <span className="font-medium">{opening.name}</span> <span className="text-zinc-500">({opening.eco})</span>
        </p>
      )}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-zinc-400">
            <th className="text-left font-normal" />
            <th className="max-w-[8rem] truncate px-2 text-right font-medium text-zinc-200">{name("w")}</th>
            <th className="max-w-[8rem] truncate px-2 text-right font-medium text-zinc-200">{name("b")}</th>
          </tr>
        </thead>
        <tbody>
          {hasRating && (
            <tr className="border-t border-zinc-800">
              <td className="py-1.5 text-zinc-400">{t.rating}</td>
              <td className="px-2 text-right tabular-nums">{playerRating(game, "w") ?? "–"}</td>
              <td className="px-2 text-right tabular-nums">{playerRating(game, "b") ?? "–"}</td>
            </tr>
          )}
          <tr className="border-t border-zinc-800">
            <td className="py-1.5 text-zinc-400">{t.accuracy}</td>
            <td className="px-2 text-right text-base font-semibold">{summary.w.accuracy.toFixed(1)}%</td>
            <td className="px-2 text-right text-base font-semibold">{summary.b.accuracy.toFixed(1)}%</td>
          </tr>
          {hasEstimate && (
            <tr className="border-t border-zinc-800">
              <td className="py-1.5 text-zinc-400">{t.playedLike}</td>
              <td className="px-2 text-right tabular-nums">
                {summary.w.estimatedElo !== null ? `~${summary.w.estimatedElo}` : "–"}
              </td>
              <td className="px-2 text-right tabular-nums">
                {summary.b.estimatedElo !== null ? `~${summary.b.estimatedElo}` : "–"}
              </td>
            </tr>
          )}
          {ORDER.map((cls) => (
            <tr key={cls} className="border-t border-zinc-800">
              <td className="py-1">
                <span className="inline-flex items-center gap-2">
                  <ClassBadge cls={cls} size={16} />
                  {classLabel[cls]}
                </span>
              </td>
              <td className="px-2 text-right tabular-nums">{summary.w.counts[cls]}</td>
              <td className="px-2 text-right tabular-nums">{summary.b.counts[cls]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {hasEstimate && <p className="text-xs text-zinc-500">{t.estimateNote}</p>}
    </div>
  );
}
