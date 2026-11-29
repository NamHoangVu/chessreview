import { t } from "@/lib/i18n";
import type { ChessComGame } from "@/lib/chesscom";

const DRAW = new Set(["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"]);

function outcome(g: ChessComGame, user: string): "win" | "loss" | "draw" {
  const me = g.white.username.toLowerCase() === user ? g.white : g.black;
  if (me.result === "win") return "win";
  if (DRAW.has(me.result)) return "draw";
  return "loss";
}

function formatTc(tc: string): string {
  if (tc.includes("/")) return `${Math.round(Number(tc.split("/")[1]) / 86400)} d/trekk`;
  const [base, inc] = tc.split("+");
  const min = Number(base) / 60;
  return `${Number.isInteger(min) ? min : base + "s"}${inc ? `+${inc}` : ""}`;
}

const color = { win: "text-emerald-400", loss: "text-red-400", draw: "text-zinc-400" } as const;
const label = { win: t.win, loss: t.loss, draw: t.draw } as const;

export default function GameList({
  games,
  username,
  onPick,
}: {
  games: ChessComGame[];
  username: string;
  onPick: (g: ChessComGame) => void;
}) {
  if (games.length === 0) return <p className="text-sm text-zinc-400">{t.noGames}</p>;
  return (
    <div>
      <h2 className="mb-2 text-sm font-medium">{t.recentGames}</h2>
      <ul className="divide-y divide-zinc-800 overflow-hidden rounded-lg border border-zinc-800">
        {games.map((g) => {
          const isWhite = g.white.username.toLowerCase() === username;
          const opp = isWhite ? g.black : g.white;
          const res = outcome(g, username);
          return (
            <li key={g.url}>
              <button
                type="button"
                onClick={() => onPick(g)}
                className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-zinc-900"
              >
                <span className={`w-14 shrink-0 text-sm font-semibold ${color[res]}`}>{label[res]}</span>
                <span className="min-w-0 flex-1 truncate">
                  {t.vs} {opp.username} <span className="text-zinc-500">({opp.rating})</span>
                </span>
                <span className="shrink-0 text-xs text-zinc-400">
                  {formatTc(g.timeControl)} · {new Date(g.endTime * 1000).toLocaleDateString("nb-NO")}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
