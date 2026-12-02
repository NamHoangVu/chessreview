"use client";

import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import { ChessComError, fetchRecentGames, type ChessComGame } from "@/lib/chesscom";
import GameList from "./GameList";
import PlayerProfile from "./PlayerProfile";
import Coach from "./Coach";
import LevelPicker from "./LevelPicker";
import type { Level } from "@/lib/depth";
import type { Color } from "@/types";

/** The username is remembered only in this browser; nothing is sent to or stored on a server. */
const STORAGE_KEY = "chess-analysis.username";

interface Props {
  /** Called with the chosen game's PGN and the side the user played (so it can be shown at the bottom). */
  onPgn: (pgn: string, side?: Color, rating?: number, startPly?: number) => void;
  error?: string | null;
  level: Level;
  onLevel: (l: Level) => void;
}

export default function GameInput({ onPgn, error, level, onLevel }: Props) {
  const [username, setUsername] = useState("");
  /** The remembered ("logged in") user, if any. */
  const [savedUser, setSavedUser] = useState<string | null>(null);
  const [games, setGames] = useState<ChessComGame[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [tab, setTab] = useState<"games" | "profile" | "coach">("games");

  /** `remembered` = reloading the saved user, so stay "logged in" even if the fetch fails. */
  async function loadGames(name: string, remembered = false, fresh = false) {
    const user = name.trim().toLowerCase();
    if (remembered) setSavedUser(user);
    setLoading(true);
    setFetchError(null);
    setGames(null);
    try {
      const result = await fetchRecentGames(user, fresh);
      setGames(result);
      setSavedUser(user);
      localStorage.setItem(STORAGE_KEY, user);
    } catch (err) {
      setFetchError(err instanceof ChessComError && err.kind !== "upstream" ? t.userNotFound : t.fetchError);
    } finally {
      setLoading(false);
    }
  }

  // Log back in automatically with the remembered username.
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    // One-time sync from localStorage (an external store) on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved) void loadGames(saved, true);
  }, []);

  function logOut() {
    localStorage.removeItem(STORAGE_KEY);
    setSavedUser(null);
    setGames(null);
    setUsername("");
    setFetchError(null);
    setTab("games");
  }

  return (
    <div className="space-y-6">
      <LevelPicker level={level} onLevel={onLevel} />

      {savedUser ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span>
              {t.loggedInAs} <span className="font-semibold">{savedUser}</span>
            </span>
            <span className="flex gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadGames(savedUser, true, true)}
                className="rounded bg-zinc-800 px-3 py-1 hover:bg-zinc-700 disabled:opacity-40"
              >
                {loading ? t.loadingGames : t.refresh}
              </button>
              <button type="button" onClick={logOut} className="rounded bg-zinc-800 px-3 py-1 hover:bg-zinc-700">
                {t.logOut}
              </button>
            </span>
          </div>
          <div className="flex gap-1 border-b border-zinc-800 text-sm">
            {(["games", "profile", "coach"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`-mb-px border-b-2 px-3 py-1.5 ${tab === k ? "border-emerald-500 text-white" : "border-transparent text-zinc-400 hover:text-zinc-200"}`}
              >
                {k === "games" ? t.tabGames : k === "profile" ? t.tabProfile : t.tabCoach}
              </button>
            ))}
          </div>
          {tab === "profile" ? (
            <PlayerProfile username={savedUser} />
          ) : tab === "coach" ? (
            <Coach username={savedUser} onOpen={(pgn, side, rating, ply) => onPgn(pgn, side, rating, ply)} />
          ) : (
            <>
              {(fetchError || error) && <p className="text-sm text-red-400">{fetchError ?? error}</p>}
              {games && (
                <GameList
                  games={games}
                  username={savedUser}
                  onPick={(g) => {
                    const asWhite = g.white.username.toLowerCase() === savedUser;
                    onPgn(g.pgn, asWhite ? "w" : "b", (asWhite ? g.white : g.black).rating);
                  }}
                />
              )}
            </>
          )}
        </div>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void loadGames(username);
          }}
        >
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
              {loading ? t.loadingGames : t.logIn}
            </button>
          </div>
          <p className="text-xs text-zinc-500">{t.rememberHint}</p>
          {(fetchError || error) && <p className="text-sm text-red-400">{fetchError ?? error}</p>}
        </form>
      )}
    </div>
  );
}
