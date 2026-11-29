// Builds public/openings.json from the lichess-org/chess-openings dataset (CC0).
// Maps "board turn castling ep" (first 4 FEN fields) -> [eco, name].
import { Chess } from "chess.js";
import { writeFileSync } from "node:fs";

const base = "https://raw.githubusercontent.com/lichess-org/chess-openings/master";
const out = {};
for (const f of ["a", "b", "c", "d", "e"]) {
  const res = await fetch(`${base}/${f}.tsv`);
  if (!res.ok) throw new Error(`Failed to fetch ${f}.tsv: ${res.status}`);
  const lines = (await res.text()).split("\n").slice(1).filter(Boolean);
  for (const line of lines) {
    const [eco, name, pgn] = line.split("\t");
    const c = new Chess();
    c.loadPgn(pgn);
    out[c.fen().split(" ").slice(0, 4).join(" ")] = [eco, name];
  }
}
writeFileSync("public/openings.json", JSON.stringify(out));
console.log(`Wrote ${Object.keys(out).length} openings`);
