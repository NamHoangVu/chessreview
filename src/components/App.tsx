"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import GameInput from "./GameInput";
import ReviewBoard from "./ReviewBoard";
import EvalGraph from "./EvalGraph";
import MoveList from "./MoveList";
import SummaryPanel from "./SummaryPanel";
import ClassBadge from "./ClassBadge";
import { parsePgn } from "@/lib/pgn";
import { analyseGame } from "@/lib/analysis";
import { classifyGame, summarise } from "@/lib/classify";
import { findOpening } from "@/lib/openings";
import { classLabel, t } from "@/lib/i18n";
import type { ParsedGame, PositionEval } from "@/types";

const DEFAULT_DEPTH = 16;

function formatEval(e: PositionEval): string {
  if (e.mate !== null) return e.mate === 0 ? "#" : `${e.mate > 0 ? "+" : "-"}M${Math.abs(e.mate)}`;
  const p = e.cp / 100;
  return `${p > 0 ? "+" : ""}${p.toFixed(2)}`;
}

export default function App() {
  const [game, setGame] = useState<ParsedGame | null>(null);
  const [evals, setEvals] = useState<PositionEval[] | null>(null);
  const [opening, setOpening] = useState<{ eco: string; name: string } | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [ply, setPly] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [depth, setDepth] = useState(DEFAULT_DEPTH);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const startAnalysis = useCallback(
    async (g: ParsedGame, d: number) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setEvals(null);
      setError(null);
      setProgress({ done: 0, total: g.moves.length + 1 });
      findOpening(g).then((o) => !ctrl.signal.aborted && setOpening(o), () => {});
      try {
        const result = await analyseGame(g, d, (done, total) => setProgress({ done, total }), ctrl.signal);
        if (!ctrl.signal.aborted) setEvals(result);
      } catch {
        if (!ctrl.signal.aborted) setError(t.engineError);
      } finally {
        if (abortRef.current === ctrl) setProgress(null);
      }
    },
    [],
  );

  const loadPgn = useCallback(
    (pgn: string) => {
      let g: ParsedGame;
      try {
        g = parsePgn(pgn);
      } catch {
        setError(t.invalidPgn);
        return;
      }
      setGame(g);
      setOpening(null);
      setPly(0);
      void startAnalysis(g, depth);
    },
    [depth, startAnalysis],
  );

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setGame(null);
    setEvals(null);
    setProgress(null);
    setError(null);
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (!game) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && ["TEXTAREA", "INPUT"].includes(e.target.tagName)) return;
      if (e.key === "ArrowRight") setPly((p) => Math.min(game.moves.length, p + 1));
      else if (e.key === "ArrowLeft") setPly((p) => Math.max(0, p - 1));
      else if (e.key === "Home") setPly(0);
      else if (e.key === "End") setPly(game.moves.length);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [game]);

  const analysis = useMemo(() => (game && evals ? classifyGame(game, evals) : null), [game, evals]);
  const summary = useMemo(() => (game && analysis ? summarise(game, analysis) : null), [game, analysis]);

  const current = ply > 0 && analysis ? analysis[ply - 1] : null;
  // Best move for the side to move in the displayed position.
  const bestUci = evals?.[ply]?.bestUci ?? null;

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{t.appName}</h1>
          <p className="text-sm text-zinc-400">{t.tagline}</p>
        </div>
        {game && (
          <button className="shrink-0 rounded bg-zinc-800 px-3 py-1 text-sm hover:bg-zinc-700" onClick={reset}>
            {t.newGame}
          </button>
        )}
      </header>

      {!game ? (
        <GameInput onPgn={loadPgn} error={error} depth={depth} onDepth={setDepth} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,640px)_1fr]">
          <div className="space-y-3">
            <p className="text-center text-sm text-zinc-300">
              {game.headers.White ?? t.white} {t.vs} {game.headers.Black ?? t.black}
              {game.headers.Result ? ` · ${game.headers.Result}` : ""}
            </p>
            <ReviewBoard game={game} ply={ply} flipped={flipped} bestUci={bestUci} />
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button className="rounded bg-zinc-800 px-3 py-1" onClick={() => setPly((p) => Math.max(0, p - 1))} aria-label={t.previous}>
                ←
              </button>
              <button
                className="rounded bg-zinc-800 px-3 py-1"
                onClick={() => setPly((p) => Math.min(game.moves.length, p + 1))}
                aria-label={t.next}
              >
                →
              </button>
              <button className="rounded bg-zinc-800 px-3 py-1 text-sm" onClick={() => setFlipped((f) => !f)}>
                {t.flip}
              </button>
              {evals && (
                <span className="ml-2 font-mono text-sm text-zinc-300">
                  {t.evaluation}: {formatEval(evals[ply])}
                </span>
              )}
            </div>
            {current && (
              <p className="flex items-center justify-center gap-2 text-sm">
                <ClassBadge cls={current.cls} />
                <span className="font-mono">{game.moves[ply - 1].san}</span>
                <span className="text-zinc-400">– {classLabel[current.cls]}</span>
              </p>
            )}
            <p className="text-center text-xs text-zinc-500">{t.hintKeys}</p>
          </div>

          <div className="space-y-4">
            {progress && (
              <div>
                <div className="mb-1 flex justify-between text-sm text-zinc-400">
                  <span>
                    {t.analysing} {t.progress} {progress.done}/{progress.total}
                  </span>
                  <button className="underline" onClick={reset}>
                    {t.cancel}
                  </button>
                </div>
                <div className="h-2 overflow-hidden rounded bg-zinc-800">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${(progress.done / progress.total) * 100}%` }}
                  />
                </div>
              </div>
            )}
            {error && (
              <p className="text-sm text-red-400">
                {error}{" "}
                <button className="underline" onClick={() => void startAnalysis(game, depth)}>
                  {t.reAnalyse}
                </button>
              </p>
            )}
            {evals && <EvalGraph evals={evals} ply={ply} onSelect={setPly} />}
            {summary && <SummaryPanel game={game} summary={summary} opening={opening} />}
            <MoveList game={game} analysis={analysis} ply={ply} onSelect={setPly} />
          </div>
        </div>
      )}

      <footer className="border-t border-zinc-800 pt-4 text-xs text-zinc-500">{t.footer}</footer>
    </main>
  );
}
