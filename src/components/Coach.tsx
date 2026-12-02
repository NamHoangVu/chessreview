"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ClassBadge from "./ClassBadge";
import {
  COACH_DEPTH,
  SECONDS_PER_GAME,
  analyseForCoach,
  buildCoachReport,
  type CoachGame,
  type CoachMove,
  type CoachProgress,
  type Phase,
} from "@/lib/coach";
import { fetchRecentGames, type ChessComGame } from "@/lib/chesscom";
import type { Color } from "@/types";

const PHASE_LABEL: Record<Phase, string> = {
  opening: "Opening (moves 1–10)",
  middlegame: "Middlegame",
  endgame: "Endgame",
};

const SIZES = [5, 10, 20];

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 rounded-lg border border-zinc-800 p-3">
      <h3 className="text-sm font-medium text-zinc-300">{title}</h3>
      {children}
    </section>
  );
}

interface Props {
  username: string;
  /** Open a game on the board at a given move. */
  onOpen: (pgn: string, side: Color, rating: number | undefined, ply: number) => void;
}

/** How many recent games are fetched, so there are enough left after filtering on time control. */
const FETCH_LIMIT = 100;
const CLASS_LABEL: Record<string, string> = { rapid: "Rapid", blitz: "Blitz", bullet: "Bullet", daily: "Daily" };
const CLASS_ORDER = ["rapid", "blitz", "bullet", "daily"];

export default function Coach({ username, onOpen }: Props) {
  const [allGames, setAllGames] = useState<ChessComGame[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetchRecentGames(username, false, FETCH_LIMIT).then(
      (g) => {
        if (!cancelled) setAllGames(g);
      },
      () => {
        if (!cancelled) setLoadFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [username]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const g of allGames ?? []) c[g.timeClass] = (c[g.timeClass] ?? 0) + 1;
    return c;
  }, [allGames]);
  // Rapid is the default when there are enough such games: very fast games say little about how you play.
  const defaultClass = (counts.rapid ?? 0) >= 3 ? "rapid" : (counts.blitz ?? 0) >= 3 ? "blitz" : "all";
  const [pickedClass, setPickedClass] = useState<string | null>(null);
  const timeClass = pickedClass ?? defaultClass;
  const games = useMemo(
    () => (allGames ?? []).filter((g) => timeClass === "all" || g.timeClass === timeClass),
    [allGames, timeClass],
  );
  const available = games.length;
  const sizes = SIZES.filter((n) => n <= available);
  if (available > 0 && !sizes.includes(available) && available < SIZES[SIZES.length - 1]) sizes.push(available);
  const [count, setCount] = useState(10);
  const chosen = Math.min(count, available);

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<CoachProgress | null>(null);
  const [analysed, setAnalysed] = useState<CoachGame[] | null>(null);
  const [analysedLabel, setAnalysedLabel] = useState("games");
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const report = useMemo(() => (analysed ? buildCoachReport(analysed) : null), [analysed]);

  async function run() {
    if (games.length === 0) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setRunning(true);
    setError(null);
    setProgress(null);
    try {
      const result = await analyseForCoach(games.slice(0, chosen), username, setProgress, ctrl.signal);
      if (!ctrl.signal.aborted) {
        setAnalysed(result);
        setAnalysedLabel(timeClass === "all" ? "games" : `${(CLASS_LABEL[timeClass] ?? timeClass).toLowerCase()} games`);
      }
    } catch {
      if (!ctrl.signal.aborted) setError("The analysis could not be completed. Please try again.");
    } finally {
      if (abortRef.current === ctrl) {
        setRunning(false);
        setProgress(null);
      }
    }
  }

  function cancel() {
    abortRef.current?.abort();
    setRunning(false);
    setProgress(null);
  }

  const open = (g: CoachGame, ply: number) =>
    onOpen(g.source.pgn, g.userColor, (g.userColor === "w" ? g.source.white : g.source.black).rating, ply);

  const exampleLine = (g: CoachGame, m: CoachMove) => (
    <li key={`${g.source.url}-${m.ply}`} className="flex items-center justify-between gap-3 text-sm">
      <span className="flex min-w-0 items-center gap-2">
        <ClassBadge cls={m.cls} size={16} />
        <span className="truncate">
          vs {g.opponent} · move {m.moveNumber}: <span className="font-mono">{m.san}</span>{" "}
          <span className="text-zinc-500">(−{Math.round(m.winLoss)}% winning chance)</span>
        </span>
      </span>
      <button
        type="button"
        onClick={() => open(g, m.ply)}
        className="shrink-0 rounded bg-zinc-800 px-2 py-0.5 text-xs hover:bg-zinc-700"
      >
        Open
      </button>
    </li>
  );

  const fraction = progress ? (progress.game - 1 + progress.done / Math.max(1, progress.total)) / progress.games : 0;

  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-400">
        The coach analyses your recent games with the engine and looks for patterns in your mistakes: which kinds cost you
        the most, in which part of the game, and under which circumstances. Everything runs in your browser, at the fast
        level (depth {COACH_DEPTH}). Choose the time control you want to work on: very fast games (bullet) say little about how you really play.
      </p>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          Time control
          <select
            value={timeClass}
            onChange={(e) => {
              setPickedClass(e.target.value);
              setAnalysed(null);
            }}
            disabled={running || !allGames}
            className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1"
          >
            <option value="all">All games ({allGames?.length ?? 0})</option>
            {CLASS_ORDER.filter((k) => counts[k]).map((k) => (
              <option key={k} value={k}>
                {CLASS_LABEL[k]} ({counts[k]})
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Games to analyse
          <select
            value={sizes.includes(count) ? count : chosen}
            onChange={(e) => setCount(Number(e.target.value))}
            disabled={running || available === 0}
            className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1"
          >
            {sizes.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {running ? (
          <button type="button" onClick={cancel} className="rounded bg-zinc-800 px-3 py-1.5 hover:bg-zinc-700">
            Cancel
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void run()}
            disabled={available === 0}
            className="rounded bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
          >
            {analysed ? "Analyse again" : "Analyse my games"}
          </button>
        )}
        {!running && chosen > 0 && <span className="text-xs text-zinc-500">about {chosen * SECONDS_PER_GAME} seconds (new games only)</span>}
      </div>

      {allGames === null && !loadFailed && <p className="text-sm text-zinc-400">Loading your games …</p>}
      {loadFailed && <p className="text-sm text-red-400">Could not load your games. Please try again later.</p>}
      {allGames !== null && available === 0 && (
        <p className="text-sm text-zinc-400">
          No {timeClass === "all" ? "" : `${(CLASS_LABEL[timeClass] ?? timeClass).toLowerCase()} `}games found among your latest {allGames.length}.
        </p>
      )}
      {timeClass === "bullet" && available > 0 && (
        <p className="text-xs text-amber-400">
          Bullet games are played so fast that mistakes there say little about how you play. Rapid or blitz gives a more useful picture.
        </p>
      )}

      {running && progress && (
        <div>
          <div className="mb-1 text-sm text-zinc-400">
            Analysing game {progress.game} of {progress.games} …
          </div>
          <div className="h-2 overflow-hidden rounded bg-zinc-800">
            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${fraction * 100}%` }} />
          </div>
        </div>
      )}
      {error && <p className="text-sm text-red-400">{error}</p>}

      {report && report.games === 0 && <p className="text-sm text-zinc-400">None of these games had enough moves to analyse.</p>}

      {report && report.games > 0 && (
        <div className="space-y-4">
          <Card title="Overview">
            <p className="text-sm text-zinc-300">
              {report.games} {analysedLabel} · {report.moves} of your moves · {report.wins}W {report.draws}D {report.losses}L ·
              average accuracy {report.avgAccuracy.toFixed(0)}% · {report.badMoves} inaccuracies or worse (
              {report.blunders} blunders)
            </p>
            {report.games < 8 && (
              <p className="text-xs text-zinc-500">
                Only {report.games} games: patterns can be coincidence. Analyse more games for a more reliable picture.
              </p>
            )}
          </Card>

          {report.summary.length > 0 && (
            <Card title="Coach's summary">
              <ul className="list-disc space-y-1.5 pl-5 text-sm text-zinc-300">
                {report.summary.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </Card>
          )}

          <Card title="Your biggest leaks">
            {report.leaks.length === 0 ? (
              <p className="text-sm text-zinc-400">
                No clear pattern yet: your mistakes are spread out over different kinds. Analyse more games to see more.
              </p>
            ) : (
              <ol className="space-y-4">
                {report.leaks.map((l, idx) => (
                  <li key={l.key} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium">
                        {idx + 1}. {l.title}
                      </span>
                      <span className="shrink-0 text-xs text-zinc-400">
                        {Math.round(l.share * 100)}% of your lost chances · {l.count} moves
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded bg-zinc-800">
                      <div className="h-full bg-red-500" style={{ width: `${Math.max(4, l.share * 100)}%` }} />
                    </div>
                    <p className="text-sm text-zinc-300">{l.tip}</p>
                    <ul className="space-y-1 pt-0.5">{l.examples.map((x) => exampleLine(x.game, x.move))}</ul>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <Card title="Where you lose points">
            <table className="w-full text-sm">
              <thead className="text-zinc-500">
                <tr>
                  <th className="text-left font-normal">Phase</th>
                  <th className="text-right font-normal">Moves</th>
                  <th className="text-right font-normal">Mistakes / 100 moves</th>
                  <th className="text-right font-normal">Avg. loss per move</th>
                </tr>
              </thead>
              <tbody>
                {report.phases.map((p) => (
                  <tr key={p.phase} className="border-t border-zinc-800">
                    <td className="py-1">
                      {PHASE_LABEL[p.phase]}
                      {report.weakest === p.phase && <span className="ml-2 text-xs text-red-400">weakest</span>}
                      {report.strongest === p.phase && <span className="ml-2 text-xs text-emerald-400">strongest</span>}
                    </td>
                    <td className="text-right tabular-nums">{p.moves}</td>
                    <td className="text-right tabular-nums">{p.badPer100.toFixed(0)}</td>
                    <td className="text-right tabular-nums">{p.avgLoss.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {report.habits.length > 0 && (
            <Card title="Habits to work on">
              <ul className="space-y-3">
                {report.habits.map((h) => (
                  <li key={h.title} className="space-y-0.5">
                    <div className="text-sm font-medium">{h.title}</div>
                    <p className="text-sm text-zinc-300">{h.text}</p>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {report.blown.length > 0 && (
            <Card title="Winning positions you did not win">
              <p className="text-sm text-zinc-400">
                In {report.blown.length} of {report.games - report.wins} games that were not wins, you had a winning
                position (at least 85% chance) at some point.
              </p>
              <ul className="space-y-1">
                {report.blown.map((g) => (
                  <li key={g.source.url} className="flex items-center justify-between gap-3 text-sm">
                    <span className="truncate">
                      vs {g.opponent} ({g.opponentRating}) · {g.result === "draw" ? "draw" : g.reason} ·{" "}
                      <span className="text-zinc-500">best chance {Math.round(g.maxChance * 100)}%</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => open(g, 0)}
                      className="shrink-0 rounded bg-zinc-800 px-2 py-0.5 text-xs hover:bg-zinc-700"
                    >
                      Open
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
