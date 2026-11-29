"use client";

import { useState } from "react";
import { t } from "@/lib/i18n";
import { ChessComError, fetchRecentGames, type ChessComGame } from "@/lib/chesscom";
import GameList from "./GameList";

interface Props {
  onPgn: (pgn: string) => void;
  error?: string | null;
  depth: number;
  onDepth: (d: number) => void;
}

export default function GameInput({ onPgn, error, depth, onDepth }: Props) {
  const [pgn, setPgn] = useState("");
  const [username, setUsername] = useState("");
  const [games, setGames] = useState<ChessComGame[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  async function load(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setFetchError(null);
    setGames(null);
    try {
      setGames(await fetchRecentGames(username));
    } catch (err) {
      setFetchError(err instanceof ChessComError && err.kind !== "upstream" ? t.userNotFound : t.fetchError);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3 text-sm">
        <label htmlFor="depth">{t.depth}</label>
        <input
          id="depth"
          type="number"
          min={8}
          max={24}
          value={depth}
          onChange={(e) => onDepth(Math.max(8, Math.min(24, Number(e.target.value) || 16)))}
          className="w-20 rounded border border-zinc-700 bg-zinc-900 px-2 py-1"
        />
      </div>

      <form className="space-y-3" onSubmit={load}>
        <label className="block text-sm font-medium" htmlFor="username">
          {t.username}
        </label>
        <div className="flex gap-2">
          <input
            id="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={t.usernamePlaceholder}
            autoComplete="off"
            className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            disabled={loading || username.trim().length < 2}
            className="rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
          >
            {loading ? t.loadingGames : t.fetchGames}
          </button>
        </div>
        {fetchError && <p className="text-sm text-red-400">{fetchError}</p>}
        {games && <GameList games={games} username={username.trim().toLowerCase()} onPick={(g) => onPgn(g.pgn)} />}
      </form>

      <div className="text-center text-xs uppercase tracking-wide text-zinc-500">{t.or}</div>

      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          onPgn(pgn);
        }}
      >
        <label className="block text-sm font-medium" htmlFor="pgn">
          {t.pastePgn}
        </label>
        <textarea
          id="pgn"
          value={pgn}
          onChange={(e) => setPgn(e.target.value)}
          placeholder={t.pgnPlaceholder}
          rows={7}
          className="w-full rounded-lg border border-zinc-700 bg-zinc-900 p-3 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button
          type="submit"
          disabled={!pgn.trim()}
          className="rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
        >
          {t.analyse}
        </button>
      </form>
    </div>
  );
}
