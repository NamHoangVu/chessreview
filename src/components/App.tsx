"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import GameInput, { type Tab } from "./GameInput";
import ReviewBoard, { type BestMovePreview } from "./ReviewBoard";
import EvalBar from "./EvalBar";
import EvalGraph from "./EvalGraph";
import MoveList from "./MoveList";
import SummaryPanel, { playerRating } from "./SummaryPanel";
import PlayerBar from "./PlayerBar";
import ClassBadge from "./ClassBadge";
import { parsePgn } from "@/lib/pgn";
import { analyseGame } from "@/lib/analysis";
import { classifyGame, summarise } from "@/lib/classify";
import { findBookNames, findOpening, openingExplainerUrl } from "@/lib/openings";
import { capturedPieces, explainMove, material } from "@/lib/explain";
import { t } from "@/lib/i18n";
import { PRESETS, resolveLevel, type Level, type Preset } from "@/lib/depth";
import type { Color, ParsedGame, PositionEval } from "@/types";

function formatEval(e: PositionEval): string {
  if (e.mate !== null) return e.mate === 0 ? "#" : `${e.mate > 0 ? "+" : "-"}M${Math.abs(e.mate)}`;
  const p = e.cp / 100;
  return `${p > 0 ? "+" : ""}${p.toFixed(2)}`;
}

export default function App() {
  const [game, setGame] = useState<ParsedGame | null>(null);
  const [evals, setEvals] = useState<PositionEval[] | null>(null);
  const [opening, setOpening] = useState<{ eco: string; name: string } | null>(null);
  const [book, setBook] = useState<(string | null)[] | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [ply, setPly] = useState(0);
  const [flipped, setFlipped] = useState(false);
  /** What the main area shows: the tabs (games, profile, coach) or the game that is being analysed. */
  const [view, setView] = useState<"browse" | "review">("browse");
  const [tab, setTab] = useState<Tab>("games");
  /** Tabs opened at least once; they stay mounted afterwards so their results are not lost when switching. */
  const [visited, setVisited] = useState<Tab[]>(["games"]);
  /** The logged-in Chess.com user, if any. */
  const [user, setUser] = useState<string | null>(null);
  /** Ply for which "play the best move" is active; any navigation returns to the real game. */
  const [previewPly, setPreviewPly] = useState<number | null>(null);
  /** Set when the user clicks "Threat" or "Best move" in the card; otherwise the default for the move is used. */
  const [arrowOverride, setArrowOverride] = useState<"best" | "threat" | null>(null);
  /** Whether the technical part of the explanation (numbers, engine line) is open. */
  const [showDetails, setShowDetails] = useState(false);
  const [level, setLevel] = useState<Level>("auto");
  /** Depth and preset actually used for the current game (Auto resolves per game). */
  const [used, setUsed] = useState<{ preset: Preset; depth: number } | null>(null);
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
      setBook(null);
      findBookNames(g).then((b) => !ctrl.signal.aborted && setBook(b), () => {});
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
    (pgn: string, side: Color = "w", rating?: number, startPly = 0) => {
      let g: ParsedGame;
      try {
        g = parsePgn(pgn);
      } catch {
        setError(t.invalidPgn);
        return;
      }
      setGame(g);
      setView("review");
      setOpening(null);
      setPly(Math.max(0, Math.min(startPly, g.moves.length)));
      // Put the user's own side at the bottom of the board.
      setFlipped(side === "b");
      const chosen = resolveLevel(level, rating);
      setUsed(chosen);
      void startAnalysis(g, chosen.depth);
    },
    [level, startAnalysis],
  );

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setGame(null);
    setView("browse");
    setEvals(null);
    setProgress(null);
    setError(null);
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  const handleUser = useCallback(
    (u: string | null) => {
      setUser(u);
      if (!u) {
        // Logged out: forget the open game and the tabs that were opened.
        reset();
        setTab("games");
        setVisited(["games"]);
      }
    },
    [reset],
  );

  const showTab = (k: Tab) => {
    setTab(k);
    setView("browse");
    setVisited((v) => (v.includes(k) ? v : [...v, k]));
  };

  useEffect(() => {
    if (!game || view !== "review") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && ["TEXTAREA", "INPUT"].includes(e.target.tagName)) return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") setPreviewPly(null);
      if (e.key === "ArrowRight") setPly((p) => Math.min(game.moves.length, p + 1));
      else if (e.key === "ArrowLeft") setPly((p) => Math.max(0, p - 1));
      else if (e.key === "Home") setPly(0);
      else if (e.key === "End") setPly(game.moves.length);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [game, view]);

  // Adjust state during render: when the displayed ply changes, drop any best-move preview.
  const [shownPly, setShownPly] = useState(ply);
  if (shownPly !== ply) {
    setShownPly(ply);
    setPreviewPly(null);
    setArrowOverride(null);
  }

  const openingNow = useMemo(() => {
    if (!book) return null;
    for (let p = Math.min(ply, book.length - 1); p >= 0; p--) if (book[p]) return book[p];
    return null;
  }, [book, ply]);
  const analysis = useMemo(() => (game && evals ? classifyGame(game, evals, book) : null), [game, evals, book]);
  const summary = useMemo(() => (game && analysis ? summarise(game, analysis) : null), [game, analysis]);

  const current = ply > 0 && analysis ? analysis[ply - 1] : null;
  const explanation = useMemo(
    () => (game && evals && analysis && ply > 0 ? explainMove(game, evals, analysis, book, ply - 1, flipped ? "b" : "w") : null),
    [game, evals, analysis, book, ply, flipped],
  );
  const preview = useMemo<BestMovePreview | null>(() => {
    if (previewPly === null || !game || !evals || previewPly < 1) return null;
    const move = game.moves[previewPly - 1];
    const best = evals[previewPly - 1]?.bestUci;
    if (!move || !best) return null;
    try {
      const chess = new Chess(move.fenBefore);
      chess.move({ from: best.slice(0, 2), to: best.slice(2, 4), promotion: best[4] });
      return { fenBefore: move.fenBefore, fenAfter: chess.fen(), uci: best };
    } catch {
      return null;
    }
  }, [previewPly, game, evals]);
  const previewing = preview !== null && previewPly === ply;
  const barEval = evals ? (previewing ? (evals[ply - 1] ?? null) : (evals[ply] ?? null)) : null;

  // Best move for the side to move in the displayed position.
  const bestUci = explanation?.best && evals ? (evals[ply - 1]?.bestUci ?? null) : null;
  // Opponent's threatened reply after the move just played, if it wasn't the best move.
  const threatUci = explanation?.threat?.uci ?? null;
  // Only one arrow at a time. After a Mistake or Blunder the most useful thing to see is what the opponent now threatens (red);
  // for smaller slips and for a Miss it is the move that should have been played (green). A click in the card overrides this.
  const arrowKind: "best" | "threat" =
    arrowOverride ?? (explanation?.threat && (current?.cls === "mistake" || current?.cls === "blunder") ? "threat" : "best");

  // Material lead (in pawns), positive = White ahead, for the player bars above/below the board.
  const fenNow = game
    ? previewing && preview
      ? preview.fenAfter
      : ply === 0
        ? game.startFen
        : game.moves[ply - 1].fenAfter
    : null;
  const matDiff = fenNow ? material(fenNow, "w") : 0;
  const playerName = (c: Color) => (game ? (game.headers[c === "w" ? "White" : "Black"] ?? (c === "w" ? t.white : t.black)) : "");
  const topColor: Color = flipped ? "w" : "b";
  const bottomColor: Color = flipped ? "b" : "w";
  const advantage = (c: Color) => Math.max(0, c === "w" ? matDiff : -matDiff);
  const captured = (c: Color) => (fenNow ? capturedPieces(fenNow, c) : []);

  return (
    <main className="mx-auto flex w-full min-w-0 max-w-[1500px] flex-col gap-4 p-4 lg:h-dvh lg:overflow-hidden">
      <header className="flex shrink-0 items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{t.appName}</h1>
          <p className={`text-sm text-zinc-400 ${view === "review" ? "lg:hidden" : ""}`}>{t.tagline}</p>
        </div>
      </header>

      {user && (
        <nav aria-label="Main" className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-800 text-sm">
          <div className="flex gap-1 overflow-x-auto overflow-y-hidden">
            {(
              [
                ["games", t.tabGames],
                ["profile", t.tabProfile],
                ["coach", t.tabCoach],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => showTab(k)}
                className={`whitespace-nowrap border-b-2 px-3 py-1.5 ${
                  view === "browse" && tab === k ? "border-emerald-500 text-white" : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {label}
              </button>
            ))}
            {game && (
              <button
                type="button"
                onClick={() => setView("review")}
                className={`whitespace-nowrap border-b-2 px-3 py-1.5 ${
                  view === "review" ? "border-emerald-500 text-white" : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {t.tabCurrent}
              </button>
            )}
          </div>
          <span className="hidden shrink-0 text-xs text-zinc-500 sm:inline">{user}</span>
        </nav>
      )}

      <div className={view === "review" && game ? "hidden" : "lg:min-h-0 lg:flex-1 lg:overflow-y-auto"}>
        <GameInput onPgn={loadPgn} error={error} level={level} onLevel={setLevel} tab={tab} visited={visited} onUser={handleUser} />
      </div>
      {game && view === "review" && (
        <div className="grid gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[auto_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
          <div className="space-y-3 lg:w-[calc(min(calc(100dvh-21rem),52vw)+2.25rem)]">
            <PlayerBar
              name={playerName(topColor)}
              rating={playerRating(game, topColor)}
              advantage={advantage(topColor)}
              captured={captured(topColor)}
            />
            <div className="flex gap-2">
              <EvalBar evalNow={barEval} flipped={flipped} />
              <div className="min-w-0 flex-1">
                <ReviewBoard
                  game={game}
                  ply={ply}
                  flipped={flipped}
                  bestUci={arrowKind === "best" ? bestUci : null}
                  threatUci={arrowKind === "threat" ? threatUci : null}
                  preview={previewing ? preview : null}
                  badgeClass={current?.cls ?? null}
                />
              </div>
            </div>
            <PlayerBar
              name={playerName(bottomColor)}
              rating={playerRating(game, bottomColor)}
              advantage={advantage(bottomColor)}
              captured={captured(bottomColor)}
            />
            {/* Fixed layout: the buttons stay in the same place whatever the move, so they can be clicked quickly. */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                className="w-11 shrink-0 rounded bg-zinc-800 py-1 hover:bg-zinc-700"
                onClick={() => {
                  setPreviewPly(null);
                  setPly((p) => Math.max(0, p - 1));
                }}
                aria-label={t.previous}
              >
                ←
              </button>
              <button
                className="w-11 shrink-0 rounded bg-zinc-800 py-1 hover:bg-zinc-700"
                onClick={() => {
                  setPreviewPly(null);
                  setPly((p) => Math.min(game.moves.length, p + 1));
                }}
                aria-label={t.next}
              >
                →
              </button>
              <button
                disabled={!explanation?.best}
                className="w-44 shrink-0 rounded bg-emerald-700 px-3 py-1 text-sm font-medium text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
                onClick={() => setPreviewPly(previewing ? null : ply)}
              >
                {previewing ? t.backToGame : t.playBest}
              </button>
              {evals && (
                <span className="ml-auto whitespace-nowrap font-mono text-sm text-zinc-300">
                  {t.evaluation}: {formatEval(evals[ply])}
                </span>
              )}
            </div>
            <p className="text-center text-xs text-zinc-500">
              {t.hintKeys}
              {game.headers.Result ? ` · ${game.headers.Result}` : ""}
            </p>
          </div>

          <div className="space-y-4 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
            {current && explanation && (
              <div className="h-72 space-y-2 overflow-y-auto rounded-lg border border-zinc-800 p-3 text-sm">
                <div className="flex gap-3">
                  <div aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-xl">
                    ♞
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5 rounded-xl rounded-tl-none bg-zinc-800/80 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="flex min-w-0 items-center gap-2 font-semibold">
                        <ClassBadge cls={current.cls} />
                        <span className="truncate">{explanation.title}</span>
                      </p>
                      {evals && <span className="shrink-0 rounded bg-zinc-950 px-1.5 py-0.5 font-mono text-xs text-zinc-200">{formatEval(evals[ply])}</span>}
                    </div>
                    <p className="text-zinc-200">{explanation.message}</p>
                  </div>
                </div>
                {explanation.threat && (
                  <button
                    type="button"
                    onClick={() => setArrowOverride("threat")}
                    title="Show this arrow on the board"
                    className={`block text-left text-red-400 hover:underline ${arrowKind === "threat" ? "underline" : ""}`}
                  >
                    {t.threatens} {explanation.threat.words} <span className="font-mono text-xs">({explanation.threat.san})</span>
                    {arrowKind === "threat" && <span className="text-xs text-zinc-500"> · arrow on the board</span>}
                  </button>
                )}
                {explanation.best && (
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => setArrowOverride("best")}
                      title="Show this arrow on the board"
                      className={`block text-left text-emerald-300 hover:underline ${arrowKind === "best" ? "underline" : ""}`}
                    >
                      {t.bestMove}: {explanation.best.words} <span className="font-mono text-xs">({explanation.best.san})</span>
                      {arrowKind === "best" && <span className="text-xs text-zinc-500"> · arrow on the board</span>}
                    </button>
                    {explanation.best.simpleWhy && <p className="text-zinc-200">{explanation.best.simpleWhy}</p>}
                    {previewing && <p className="text-xs text-zinc-400">{t.previewNote}</p>}
                  </div>
                )}
                {explanation.tip && (
                  <p className="rounded bg-zinc-900 px-2 py-1.5 text-xs text-zinc-300">
                    <span className="font-semibold text-amber-300">Tip: </span>
                    {explanation.tip}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setShowDetails((v) => !v)}
                  aria-expanded={showDetails}
                  className="text-xs text-zinc-400 underline hover:text-zinc-200"
                >
                  {showDetails ? "Hide details" : "Show details"}
                </button>
                {showDetails && (
                  <div className="space-y-1.5 border-t border-zinc-800 pt-2 text-zinc-400">
                    {explanation.lines.map((l, k) => (
                      <p key={k}>{l}</p>
                    ))}
                    {explanation.best?.why.map((w, k) => (
                      <p key={`w${k}`}>{w}</p>
                    ))}
                    {explanation.best?.line && (
                      <p className="font-mono text-xs">
                        {t.bestLine}: {explanation.best.line}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            {!(current && explanation) && (
              <div className="flex h-72 items-center justify-center rounded-lg border border-dashed border-zinc-800 p-3 text-center text-sm text-zinc-500">
                {evals
                  ? "Press → (or click a move) to step through the game. Every move gets a short explanation here."
                  : "The explanation for each move appears here when the analysis is done."}
              </div>
            )}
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
                <button className="underline" onClick={() => void startAnalysis(game, used?.depth ?? PRESETS.standard.depth)}>
                  {t.reAnalyse}
                </button>
              </p>
            )}
            {evals && used && (
              <div className="flex items-baseline justify-between gap-3 text-xs text-zinc-500">
                {/* The opening reached so far, like on Chess.com; it keeps the last known name once the game leaves theory. */}
                <p className="flex min-w-0 items-baseline gap-2">
                  <span className="min-w-0 truncate text-zinc-300" title={openingNow ?? undefined}>
                    {openingNow ? (
                      <>
                        <span className="text-zinc-500">Opening: </span>
                        {openingNow}
                      </>
                    ) : (
                      <span className="text-zinc-500">Opening: not yet</span>
                    )}
                  </span>
                  {openingNow && (
                    <a
                      href={openingExplainerUrl(openingNow)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 text-emerald-400 underline hover:text-emerald-300"
                      title="Opens this opening on Lichess (moves, how often it is played and results) in a new tab"
                    >
                      Learn about it ↗
                    </a>
                  )}
                </p>
                <p className="shrink-0">
                  {t.analysedAt} {used.depth} ({PRESETS[used.preset].label})
                </p>
              </div>
            )}
            {evals && <EvalGraph evals={evals} ply={ply} onSelect={setPly} />}
            {/* Side by side on wide screens so the summary is visible without scrolling. */}
            <div className="grid gap-4 xl:grid-cols-2">
              <MoveList game={game} analysis={analysis} ply={ply} onSelect={setPly} />
              {summary && <SummaryPanel game={game} summary={summary} opening={opening} />}
            </div>
          </div>
        </div>
      )}

      <footer className="shrink-0 border-t border-zinc-800 pt-3 text-xs text-zinc-500">{t.footer}</footer>
    </main>
  );
}
