import { Chess } from "chess.js";
import type { GameMove, ParsedGame } from "@/types";

/** Parse a PGN string into a flat list of moves with FENs. Throws on invalid PGN. */
export function parsePgn(pgn: string): ParsedGame {
  const trimmed = pgn.trim();
  if (!trimmed) throw new Error("empty pgn");

  const loaded = new Chess();
  loaded.loadPgn(trimmed);
  const headers = loaded.getHeaders() as Record<string, string>;
  const history = loaded.history({ verbose: true });
  if (history.length === 0) throw new Error("no moves");

  const startFen = headers.FEN && headers.SetUp === "1" ? headers.FEN : new Chess().fen();
  const moves: GameMove[] = history.map((m) => ({
    san: m.san,
    uci: m.from + m.to + (m.promotion ?? ""),
    color: m.color,
    fenBefore: m.before,
    fenAfter: m.after,
  }));
  return { headers, moves, startFen };
}
