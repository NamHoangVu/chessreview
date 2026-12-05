import { Chess, type Move, type Square } from "chess.js";
import type { MoveAnalysis, MoveClass, ParsedGame, PositionEval } from "@/types";
import { winPercent } from "@/lib/classify";
import { classLabel } from "@/lib/i18n";

/**
 * Plain-English explanations for each move, generated locally from the engine
 * evaluations plus chess rules (material, checks, mates, opening book).
 * No server or AI service is involved.
 */

/** What kind of mistake a bad move was (used by the coach to count and rank mistakes). */
export type ErrorKind =
  | "allows-mate"
  | "hangs-piece"
  | "loses-material"
  | "line-loss"
  | "trade-behind"
  | "ignored-threat"
  | "misses-mate"
  | "misses-capture"
  | "allows-check"
  | "allows-promotion"
  | "other";

export interface Explanation {
  headline: string;
  /** Set for Inaccuracy, Mistake, Miss and Blunder: the most concrete reason found. */
  kind?: ErrorKind;
  /** Short plain-language explanation for beginners. The technical version is in `lines` and `best.why`. */
  simple: string[];
  /** Heading for the speech bubble, e.g. "Bc5 is an inaccuracy". */
  title: string;
  /** The friendly message in the speech bubble: a short lead-in followed by the first plain-language sentences. */
  message: string;
  /** A one-sentence lesson for this kind of mistake. */
  tip?: string;
  /** Reasons, one sentence each. */
  lines: string[];
  /** The engine's best move in the position before this move. */
  best?: {
    san: string;
    /** The move in everyday words, e.g. "knight takes the pawn on f7". */
    words: string;
    /** Why it is better, in everyday words (may be empty). */
    simpleWhy: string;
    /** What the move does, e.g. "captures the knight on f7" (may be empty). */
    description: string;
    /** Why this is the best move, one sentence each. */
    why: string[];
    /** Best line as numbered SAN, e.g. "12. Nf3 Nc6 13. Bb5". */
    line: string;
  };
  /** The opponent's best reply to the move just played, shown when it was not the best move. */
  threat?: {
    uci: string;
    san: string;
    /** The move in everyday words. */
    words: string;
  };
}

const NAME: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Material (pawn units) from `color`'s point of view. */
export function material(fen: string, color: "w" | "b"): number {
  let total = 0;
  for (const row of new Chess(fen).board())
    for (const sq of row) if (sq) total += (sq.color === color ? 1 : -1) * VALUE[sq.type];
  return total;
}

function playUci(fen: string, uci: string): { chess: Chess; move: Move } | null {
  try {
    const chess = new Chess(fen);
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return { chess, move };
  } catch {
    return null;
  }
}

/** Short description of what a move does, e.g. "captures the knight on f7 and gives check". */
function describe(m: Move): string {
  const parts: string[] = [];
  if (m.isKingsideCastle()) parts.push("castles kingside");
  else if (m.isQueensideCastle()) parts.push("castles queenside");
  else if (m.captured) parts.push(`captures the ${NAME[m.captured]} on ${m.to}`);
  if (m.promotion) parts.push(`promotes to a ${NAME[m.promotion]}`);
  if (m.san.endsWith("#")) parts.push("delivers checkmate");
  else if (m.san.endsWith("+")) parts.push("gives check");
  return parts.join(" and ");
}

type Standing = "winning" | "better" | "roughly equal" | "worse" | "losing";

/** Position assessment from the mover's point of view, from win probability. */
function standing(moverCp: number): Standing {
  const w = winPercent(moverCp);
  if (w >= 75) return "winning";
  if (w >= 58) return "better";
  if (w >= 42) return "roughly equal";
  if (w >= 25) return "worse";
  return "losing";
}

function fmt(e: PositionEval): string {
  if (e.mate !== null) return e.mate === 0 ? "#" : `${e.mate > 0 ? "+" : "-"}M${Math.abs(e.mate)}`;
  const p = e.cp / 100;
  return `${p > 0 ? "+" : ""}${p.toFixed(2)}`;
}

/** Evaluation from the mover's point of view (sign = +1 for White, -1 for Black). */
function fmtFor(e: PositionEval, sign: 1 | -1): string {
  if (e.mate !== null) return e.mate === 0 ? "#" : `${sign * e.mate > 0 ? "+" : "-"}M${Math.abs(e.mate)}`;
  const p = (sign * e.cp) / 100;
  return `${p > 0 ? "+" : ""}${p.toFixed(2)}`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const PIECE_WORD: Record<string, [string, string]> = {
  q: ["a queen", "queens"],
  r: ["a rook", "rooks"],
  b: ["a bishop", "bishops"],
  n: ["a knight", "knights"],
  p: ["a pawn", "pawns"],
};
const PIECE_ORDER = ["q", "r", "b", "n", "p"];

/** How many pieces of each type (no kings) `color` has. */
function pieceCounts(chess: Chess, color: "w" | "b"): Record<string, number> {
  const out: Record<string, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  for (const row of chess.board()) for (const sq of row) if (sq && sq.color === color && sq.type !== "k") out[sq.type]++;
  return out;
}

const INITIAL_COUNTS: Record<string, number> = { q: 1, r: 2, b: 2, n: 2, p: 8 };

/**
 * Enemy pieces `color` has captured, as a flat list ordered by value (queen first), for showing
 * as little captured-piece icons next to a player's name — like chess.com's board headers.
 */
export function capturedPieces(fen: string, color: "w" | "b"): { type: string; color: "w" | "b" }[] {
  const enemy = color === "w" ? "b" : "w";
  const counts = pieceCounts(new Chess(fen), enemy);
  const out: { type: string; color: "w" | "b" }[] = [];
  for (const t of PIECE_ORDER) {
    const missing = (INITIAL_COUNTS[t] ?? 0) - (counts[t] ?? 0);
    for (let i = 0; i < missing; i++) out.push({ type: t, color: enemy });
  }
  return out;
}

/** "a queen, two rooks and 5 pawns" */
function listPieces(counts: Record<string, number>): string {
  const parts: string[] = [];
  for (const t of PIECE_ORDER) {
    const n = counts[t] ?? 0;
    if (n <= 0) continue;
    parts.push(n === 1 ? PIECE_WORD[t][0] : (n === 2 ? "two" : String(n)) + " " + PIECE_WORD[t][1]);
  }
  if (parts.length === 0) return "nothing";
  return parts.length === 1 ? parts[0] : parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1];
}

const diffCounts = (from: Record<string, number>, to: Record<string, number>) => {
  const out: Record<string, number> = {};
  for (const t of PIECE_ORDER) out[t] = Math.max(0, (from[t] ?? 0) - (to[t] ?? 0));
  return out;
};
const totalPieces = (c: Record<string, number>) => PIECE_ORDER.filter((t) => t !== "p").reduce((n, t) => n + (c[t] ?? 0), 0);

/**
 * Plays out the engine's line from the position after the move that was played, up to a point where no capture is
 * pending, and reports what each side has lost and what is left. Null if the line is too short.
 */
function lineOutcome(fenAfter: string, pv: string[], color: "w" | "b") {
  const enemy = other(color);
  const sim = new Chess(fenAfter);
  const fens: string[] = [];
  const quiet: boolean[] = [];
  const used: string[] = [];
  for (const uci of pv) {
    try {
      const mv = sim.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      fens.push(sim.fen());
      quiet.push(!mv.captured && !mv.promotion);
      used.push(uci);
    } catch {
      break;
    }
  }
  let n = 0;
  for (let k = fens.length; k >= 2; k--) {
    if (quiet[k - 1] && quiet[k - 2]) {
      n = k;
      break;
    }
  }
  if (n < 2) return null;
  const start = new Chess(fenAfter);
  const end = new Chess(fens[n - 1]);
  const moverStart = pieceCounts(start, color);
  const enemyStart = pieceCounts(start, enemy);
  const moverEnd = pieceCounts(end, color);
  const enemyEnd = pieceCounts(end, enemy);
  return {
    line: pvToSan(fenAfter, used.slice(0, Math.min(n, 6))),
    balanceStart: material(fenAfter, color),
    balanceEnd: material(fens[n - 1], color),
    moverLost: diffCounts(moverStart, moverEnd),
    enemyLost: diffCounts(enemyStart, enemyEnd),
    moverEnd,
    enemyEnd,
    tradedEach: Object.fromEntries(
      PIECE_ORDER.filter((t) => t !== "p").map((t) => [t, Math.min(diffCounts(moverStart, moverEnd)[t], diffCounts(enemyStart, enemyEnd)[t])]),
    ) as Record<string, number>,
    traded: totalPieces(moverStart) + totalPieces(enemyStart) - totalPieces(moverEnd) - totalPieces(enemyEnd) >= 2,
  };
}

/**
 * Explains a bad move from how the engine's line continues (used when there is no simpler reason):
 * either the mover loses material along the way, or trades pieces while already behind.
 */
function lineReason(fenAfter: string, pv: string[], color: "w" | "b", side: string): { text: string; kind: "line-loss" | "trade-behind" } | null {
  const o = lineOutcome(fenAfter, pv, color);
  if (!o) return null;
  const lostNet = o.balanceEnd - o.balanceStart;
  if (lostNet <= -1) {
    const gained = listPieces(o.enemyLost);
    return {
      kind: "line-loss",
      text:
        "In the engine's line (" + o.line + "), " + side + " loses " + listPieces(o.moverLost) +
        (gained === "nothing" ? "." : " and only wins " + gained + "."),
    };
  }
  if (o.balanceEnd <= -2 && o.traded) {
    const each = listPieces(o.tradedEach);
    return {
      kind: "trade-behind",
      text:
        (each === "nothing" ? "It trades pieces" : "It trades off " + each + " on each side") + " while " + side +
        " is already behind in material. In the engine's line (" + o.line + "), " + side +
        " is left with " + listPieces(o.moverEnd) + " against " + listPieces(o.enemyEnd) + ".",
    };
  }
  return null;
}

/**
 * The first thing the side that moves first in `pv` attacks along its own moves, for example
 * "d4 attacks the bishop on c5 (which is undefended) and the knight on e5". Empty if nothing is attacked.
 */
function firstAttackIdea(fen: string, pv: string[], color: "w" | "b", firstIndex: number): string {
  const sim = new Chess(fen);
  let firstCheck = "";
  for (let j = 0; j < Math.min(pv.length, 5); j++) {
    const before = sim.fen();
    let mv: Move;
    try {
      mv = sim.move({ from: pv[j].slice(0, 2), to: pv[j].slice(2, 4), promotion: pv[j][4] });
    } catch {
      break;
    }
    if (j % 2 !== 0) continue; // only the moves of the side that starts the line
    const attack = featuresOf(mv, sim, before, color, firstIndex + j).find((x) => x.tag.startsWith("attack:"));
    if (attack) return `${mv.san} ${attack.text.replace(/^It /, "")}`;
    if (!firstCheck && mv.san.endsWith("+")) firstCheck = `${mv.san} gives check.`;
  }
  return firstCheck;
}

/**
 * The engine's main line after the played move (the opponent moves first), with the first thing the opponent
 * attacks in it. Used when no simpler reason was found, so the explanation shows what the engine expects.
 */
function mainLineText(fenAfter: string, pv: string[], opponent: "w" | "b", firstIndex: number): string | null {
  if (pv.length < 2) return null;
  const line = pvToSan(fenAfter, pv.slice(0, 6));
  if (!line) return null;
  const idea = firstAttackIdea(fenAfter, pv, opponent, firstIndex);
  return `The engine's main line is ${line}.${idea ? ` In it, ${idea}` : ""}`;
}

/** First letter in upper case. */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A move in plain words, e.g. "pawn to b8, becoming a queen (check)" or "knight takes the pawn on f7". */
function moveInWords(m: Move): string {
  if (m.isKingsideCastle()) return "castles short";
  if (m.isQueensideCastle()) return "castles long";
  let s = m.captured ? `${NAME[m.piece]} takes the ${NAME[m.captured]} on ${m.to}` : `${NAME[m.piece]} to ${m.to}`;
  if (m.promotion) s += `, becoming a ${NAME[m.promotion]}`;
  if (m.san.endsWith("#")) s += " (checkmate)";
  else if (m.san.endsWith("+")) s += " (check)";
  return s;
}

/** How to refer to the player who made the move and to their opponent, seen from `viewer` (the user's side). */
function whoIs(color: "w" | "b", viewer?: "w" | "b") {
  if (!viewer) {
    const me = color === "w" ? "White" : "Black";
    const op = color === "w" ? "Black" : "White";
    return { subj: me, poss: "the", opp: op, oppPoss: `${op}'s`, be: "is", oppWas: "was" };
  }
  return color === viewer
    ? { subj: "You", poss: "your", opp: "your opponent", oppPoss: "your opponent's", be: "are", oppWas: "was" }
    : { subj: "Your opponent", poss: "their", opp: "you", oppPoss: "your", be: "is", oppWas: "were" };
}

/** Everyday wording for the technical sentences, used in the short explanation. */
function plain(text: string): string {
  return text
    .replace(/^It starts a forced checkmate in (\d+)\./, (_m, n) => `It leads to checkmate in ${n} ${n === "1" ? "move" : "moves"}.`)
    .replace(/^In the engine's line it wins material: about (\d+) points? up once the exchanges are over\./, "It wins material (about $1 points).")
    .replace(/^It gives up about (\d+) points? of material on purpose\..*$/, "It gives up material on purpose for a strong attack.")
    .replace(/, which was under attack/g, ", which was being attacked")
    .replace(/, which had no protection/g, ", which nothing protected")
    .replace(/\(which is undefended\)/g, "(nothing protects it)")
    .replace(/\bdefends the\b/g, "protects the")
    .replace(/^It develops the (\w+), bringing another piece into the game\./, "It brings the $1 into the game.")
    .replace(/^It opens up the (\w+) on (\w\d), which gets more room to move\./, "It frees the $1 on $2 so it can move more.")
    .replace(/^It takes a central square with a pawn, which gives the pieces more room\./, "It puts a pawn in the center, which gives the pieces room.")
    .replace(/, so the opponent has to respond to the threat\./, ", so the opponent has to react.");
}

/** The reasons for the best move that make sense to a beginner, in everyday wording (at most two). */
function simpleWhyOf(why: string[]): string {
  const keep = why.filter((w) =>
    /^(It starts a forced checkmate|It delivers checkmate|In the engine's line it wins material|It gives up about|It gives check|It attacks|It defends|It moves the|It captures the|It deals with|Castling|It develops|It takes a central|It opens up)/.test(w),
  );
  return keep.slice(0, 2).map(plain).join(" ");
}

/** One short lesson per kind of mistake. */
const TIPS: Record<ErrorKind | "missed-chance", string> = {
  "allows-mate": "Before every move, look at your king: can your opponent give check, and where could you go?",
  "hangs-piece": "Before you let go of a piece, ask: can my opponent take it for free?",
  "loses-material": "Look at every capture your opponent has after your move.",
  "line-loss": "Look one move further: after your move and their best reply, are you still safe?",
  "trade-behind": "When you are behind in material, avoid trading pieces.",
  "ignored-threat": "First ask: what is my opponent threatening right now?",
  "misses-mate": "When your opponent slips, look for checks first. One of them might be checkmate.",
  "misses-capture": "Look for free pieces: is something of your opponent's unprotected?",
  "allows-check": "Check what checks your opponent has before you move.",
  "allows-promotion": "Watch pawns that are close to the last row. Stop them early, or you face a new queen.",
  other: "Before each move, check what changed on the board and what your opponent wants.",
  "missed-chance": "When your opponent makes a mistake, slow down and look for checks and captures first.",
};

/** "<san> is ..." for the heading of the speech bubble. */
const CLASS_PHRASE: Record<MoveClass, string> = {
  brilliant: "a brilliant move",
  great: "a great move",
  best: "the best move",
  excellent: "an excellent move",
  good: "a good move",
  book: "a book move",
  inaccuracy: "an inaccuracy",
  mistake: "a mistake",
  miss: "a miss",
  blunder: "a blunder",
};

/** First words of the message when the move was the user's own. */
const LEAD_MINE: Record<MoveClass, string> = {
  brilliant: "Brilliant!",
  great: "Great find!",
  best: "Spot on.",
  excellent: "Very good.",
  good: "Good move.",
  book: "A standard opening move.",
  inaccuracy: "Not the most accurate.",
  mistake: "That is a mistake.",
  miss: "You missed a chance.",
  blunder: "Ouch, that is a blunder.",
};

/** First words of the message when the move was the opponent's. */
const LEAD_OPPONENT: Record<MoveClass, string> = {
  brilliant: "Your opponent found a brilliant idea.",
  great: "Your opponent found a strong move.",
  best: "Your opponent played the best move.",
  excellent: "A very good move by your opponent.",
  good: "A decent move by your opponent.",
  book: "A standard opening move.",
  inaccuracy: "Your opponent slipped a little.",
  mistake: "Your opponent made a mistake.",
  miss: "Your opponent missed something.",
  blunder: "Your opponent blundered!",
};

/** Classes where the move was at least nearly as good as the engine's choice. */
const GOOD_CLASSES = new Set<MoveClass>(["brilliant", "great", "best", "excellent", "good", "book"]);

export function explainMove(
  game: ParsedGame,
  evals: PositionEval[],
  analysis: MoveAnalysis[],
  book: (string | null)[] | null,
  i: number,
  /** The user's side; if given, the short explanation says "you" and "your opponent" instead of White and Black. */
  viewer?: "w" | "b",
): Explanation {
  const m = game.moves[i];
  const a = analysis[i];
  const before = evals[i];
  const after = evals[i + 1];
  const sign = m.color === "w" ? 1 : -1;
  const side = m.color === "w" ? "White" : "Black";
  const moverBefore = sign * before.cp;
  const moverAfter = sign * after.cp;
  const standBefore = standing(moverBefore);
  const standAfter = standing(moverAfter);

  const played = new Chess(m.fenBefore).move(m.san);
  const prev = i > 0 ? game.moves[i - 1] : null;
  const lines: string[] = [];

  // Opponent's best reply to the played move, and the material balance after it.
  const reply = after.bestUci ? playUci(m.fenAfter, after.bestUci) : null;
  const matBefore = material(m.fenBefore, m.color);
  const matAfterReply = reply ? material(reply.chess.fen(), m.color) : material(m.fenAfter, m.color);
  const matDelta = matAfterReply - matBefore;

  // What the engine would have played instead.
  const bestPlay = before.bestUci && before.bestUci !== m.uci ? playUci(m.fenBefore, before.bestUci) : null;

  // The engine's move would have won a much bigger piece than the move played did.
  const missedCapture =
    !!bestPlay?.move.captured &&
    VALUE[bestPlay.move.captured] >= 3 &&
    VALUE[bestPlay.move.captured] >= (played.captured ? VALUE[played.captured] : 0) + 3;

  const headline = `${m.san} — ${classLabel[a.cls]}`;
  let kind: ErrorKind | undefined;

  if (GOOD_CLASSES.has(a.cls)) {
    const bookName = book?.[i + 1];
    if (a.cls === "brilliant") {
      lines.push(
        `${side} gives up the ${NAME[played.piece]} on ${played.to}, but it works: the engine still rates the position as ${standAfter} for ${side} (${fmt(after)}), so the material is repaid with activity or a lasting attack.`,
      );
    } else if (a.cls === "great" && before.multi && before.multi.second !== null) {
      const secondBest: PositionEval = { cp: before.multi.second, mate: null, bestUci: null, depth: 0 };
      lines.push(
        `It is close to the only good move here: the next best alternative would drop the evaluation from ${fmtFor(before, sign)} to ${fmtFor(secondBest, sign)} for ${side}.`,
      );
    } else if (a.cls === "book" && bookName) {
      lines.push(`A well-known opening move (${bookName}).`);
    }

    if (m.san.endsWith("#")) lines.push("This delivers checkmate and ends the game.");
    else if (after.mate !== null && sign * after.mate > 0)
      lines.push(`It leads to a forced checkmate in ${Math.abs(after.mate)}.`);

    const does = describe(played);
    const recapture = !!(prev && prev.uci.slice(2, 4) === played.to && played.captured);
    if (recapture) lines.push(`It recaptures, taking the ${NAME[played.captured!]} on ${played.to}.`);
    else if (does && !m.san.endsWith("#")) lines.push(`It ${does}.`);

    if (a.cls !== "brilliant" && !bookName && !recapture && matDelta >= 2)
      lines.push(`It wins material: after the best reply ${side} is up ${plural(matDelta, "point")} of material compared to before.`);

    // What the move concretely does in this position: answers a threat, defends something, opens a line, ...
    const ideas = featuresOf(played, new Chess(m.fenAfter), m.fenBefore, m.color, i).filter((f) => f.tag !== "check");
    for (const f of ideas.slice(0, 3)) lines.push(f.text);

    if (bestPlay && missedCapture && a.cls === "good") {
      lines.push(`It misses the chance to win the ${NAME[bestPlay.move.captured!]} on ${bestPlay.move.to} with ${bestPlay.move.san}.`);
    }

    // Context from the evaluation.
    if (m.san.endsWith("#")) {
      // Game over; nothing more to say about the evaluation.
    } else if (standBefore === standAfter) {
      lines.push(
        standAfter === "roughly equal"
          ? "It keeps the balance; the position stays roughly equal."
          : standAfter === "worse" || standAfter === "losing"
            ? `${side} is still ${standAfter}, but this is the most resilient defence.`
            : `It keeps ${side}'s ${standAfter === "winning" ? "winning " : ""}advantage intact.`,
      );
    } else if (moverAfter > moverBefore) {
      lines.push(`The position improves for ${side}: from ${standBefore} to ${standAfter}.`);
    } else {
      lines.push(`It is the best way to limit the damage; the position is ${standAfter} for ${side}.`);
    }
  } else {
    // inaccuracy / mistake / miss / blunder: find the most concrete reason.
    kind = "other";
    if (a.cls === "miss" && prev) {
      lines.push(`${m.color === "w" ? "Black" : "White"}'s last move (${prev.san}) was a mistake, but this move does not take advantage of it.`);
    }
    const sanReply = reply?.move.san;
    // A capture only counts as lost material if the engine's longer line confirms it (a protected piece can be
    // taken and then recaptured, which is a trade and not a loss).
    const lo = lineOutcome(m.fenAfter, after.pv ?? [], m.color);
    const lineLoss = lo ? lo.balanceEnd - lo.balanceStart : null;
    // If the engine's line is too short to show how an exchange ends, check by hand whether the mover can simply
    // recapture on that square (then the capture is a trade, not a loss).
    const canRecapture = !!reply && reply.chess.moves({ verbose: true }).some((mv) => mv.to === reply.move.to && !!mv.captured);
    const exchangeLoss = reply && canRecapture ? matDelta + VALUE[reply.move.piece] : matDelta;
    const confirmed = lineLoss !== null ? lineLoss <= -2 : exchangeLoss <= -2;
    const lostPoints = lineLoss !== null ? Math.abs(Math.min(lineLoss, matDelta)) : Math.abs(exchangeLoss);
    if (after.mate !== null && sign * after.mate < 0 && after.mate !== 0) {
      kind = "allows-mate";
      lines.push(`It allows a forced checkmate in ${Math.abs(after.mate)}${sanReply ? `, starting with ${sanReply}` : ""}.`);
    } else if (reply && reply.move.captured && reply.move.to === played.to && VALUE[reply.move.captured] >= 3 && matDelta <= -2 && confirmed) {
      kind = "hangs-piece";
      lines.push(
        `It leaves the ${NAME[reply.move.captured]} on ${played.to} hanging: ${sanReply} wins it and ${side} cannot get it back, about ${plural(lostPoints, "point")} of material lost.`,
      );
    } else if (reply && reply.move.captured && matDelta <= -2 && confirmed) {
      kind = "loses-material";
      lines.push(`It lets the opponent win the ${NAME[reply.move.captured]} on ${reply.move.to} with ${sanReply}, losing ${plural(lostPoints, "point")} of material.`);
    } else if (
      reply &&
      reply.move.captured &&
      reply.move.to === played.to &&
      canRecapture &&
      !lo && // with a long enough engine line the richer explanation further down is used instead
      material(m.fenAfter, m.color) <= -2
    ) {
      // The moved piece is protected, so the capture is a trade. Offering trades while behind helps the opponent.
      kind = "trade-behind";
      lines.push(
        `It offers a trade on ${played.to} (${sanReply}) while ${side} is ${plural(-material(m.fenAfter, m.color), "point")} behind in material, which mostly helps the opponent.`,
      );
    } else if (before.mate !== null && sign * before.mate > 0) {
      kind = "misses-mate";
      lines.push(`It misses a forced checkmate in ${Math.abs(before.mate)}.`);
    } else if (bestPlay && missedCapture) {
      kind = "misses-capture";
      lines.push(`It misses the chance to win the ${NAME[bestPlay.move.captured!]} on ${bestPlay.move.to}.`);
    } else if (reply && reply.move.promotion) {
      kind = "allows-promotion";
      lines.push(`It allows ${sanReply}: a pawn reaches the last row and becomes a ${NAME[reply.move.promotion]}.`);
    } else if (reply && sanReply?.endsWith("+")) {
      kind = "allows-check";
      lines.push(`It allows ${sanReply}, which gives check and seizes the initiative.`);
    } else {
      // No tactic found: say what the opponent's best answer does instead.
      let replyText: string | null = null;
      if (reply) {
        const enemySide = m.color === "w" ? "Black" : "White";
        const ideas = featuresOf(reply.move, reply.chess, m.fenAfter, other(m.color), i + 1)
          .filter((f) => f.tag !== "check")
          .slice(0, 2);
        if (ideas.length > 0) replyText = `${enemySide}'s best reply is ${reply.move.san}. ${ideas.map((f) => f.text).join(" ")}`;
      }
      const ignored = ignoredThreat(m.fenBefore, m.fenAfter, played, m.color);
      const viaLine = ignored ? null : lineReason(m.fenAfter, after.pv ?? [], m.color, side);
      if (ignored) kind = "ignored-threat";
      else if (viaLine) kind = viaLine.kind;
      const viaMain = ignored || viaLine ? null : mainLineText(m.fenAfter, after.pv ?? [], other(m.color), i + 1);
      lines.push(
        ignored?.text ??
          viaLine?.text ??
          viaMain ??
          replyText ??
          "There is no single tactic behind this; the move simply lets the opponent improve their position more than necessary.",
      );
    }
    lines.push(
      standBefore === standAfter
        ? `${side} stays ${standAfter}, but the evaluation drops from ${fmt(before)} to ${fmt(after)}.`
        : `The position goes from ${standBefore} to ${standAfter} for ${side} (${fmt(before)} → ${fmt(after)}).`,
    );
  }

  // The "best move" section is only shown when there was a better move than the one played
  // (Good, Inaccuracy, Mistake, Blunder). For Best and Brilliant moves there is nothing to add.
  let best: Explanation["best"];
  const hadBetter = a.cls === "good" || a.cls === "inaccuracy" || a.cls === "mistake" || a.cls === "miss" || a.cls === "blunder";
  const bestMove = hadBetter && before.bestUci && before.bestUci !== m.uci ? (bestPlay ?? playUci(m.fenBefore, before.bestUci)) : null;
  if (bestMove) {
    best = {
      san: bestMove.move.san,
      description: describe(bestMove.move),
      why: whyBest({
        fenBefore: m.fenBefore,
        bestMove,
        playedMove: { chess: new Chess(m.fenAfter), move: played },
        pv: before.pv ?? [],
        color: m.color,
        side,
        index: i,
        before,
        after,
        playedSan: m.san,
        winLoss: a.winLoss,
      }),
      line: pvToSan(m.fenBefore, before.pv ?? []),
      words: moveInWords(bestMove.move),
      simpleWhy: "",
    };
    best.simpleWhy = simpleWhyOf(best.why);
  }

  // The opponent's best reply to the move played, shown as a threat on the board whenever the
  // move was not the engine's top choice (so there is something concrete to watch out for).
  const threat = hadBetter && reply ? { uci: after.bestUci!, san: reply.move.san, words: moveInWords(reply.move) } : undefined;

  // ---- Short explanation in everyday language (the technical one stays in `lines` and `best.why`) ----
  const who = whoIs(m.color, viewer);
  const simple: string[] = [];
  let tip: string | undefined;
  if (GOOD_CLASSES.has(a.cls)) {
    if (a.cls === "brilliant") simple.push("A brilliant move: a piece is given up on purpose, and it pays off.");
    else if (a.cls === "great") simple.push("Almost the only good move here. Most other moves would have been much worse.");
    else if (a.cls === "book" && book?.[i + 1]) simple.push(`This opening is called the ${book[i + 1]}.`);
    if (m.san.endsWith("#")) simple.push("Checkmate!");
    else if (after.mate !== null && sign * after.mate > 0) simple.push(`This leads to checkmate in ${plural(Math.abs(after.mate), "move")}.`);
    for (const f of featuresOf(played, new Chess(m.fenAfter), m.fenBefore, m.color, i).filter((x) => x.tag !== "check").slice(0, 2))
      simple.push(plain(f.text));
    if (bestPlay && missedCapture && a.cls === "good") {
      simple.unshift(`There was something even better: ${moveInWords(bestPlay.move)} would have won the ${NAME[bestPlay.move.captured!]}.`);
    }
    if (!m.san.endsWith("#")) {
      if (standBefore === standAfter)
        simple.push(
          standAfter === "roughly equal"
            ? "The position stays about equal."
            : standAfter === "worse" || standAfter === "losing"
              ? `${who.subj} ${who.be} still behind, but this was the best defence.`
              : `${who.subj} kept ${who.poss} advantage.`,
        );
      else if (moverAfter > moverBefore) simple.push(`${cap(who.poss)} position got better.`);
      else simple.push("This limited the damage.");
    }
  } else {
    const rw = reply ? moveInWords(reply.move) : "";
    if (a.cls === "miss" && prev) simple.push(`${cap(who.opp)} made a mistake on the last move, but this move did not take advantage of it.`);
    switch (kind) {
      case "allows-mate":
        simple.push(reply ? `${who.subj} walked into checkmate: ${who.opp} can play ${rw}.` : `${who.subj} allowed a forced checkmate.`);
        break;
      case "hangs-piece":
        if (reply?.move.captured) {
          const what = NAME[reply.move.captured];
          simple.push(
            viewer && m.color !== viewer
              ? `Your opponent left their ${what} on ${played.to} hanging. It is free for you: ${rw}.`
              : `${who.subj} left ${who.poss} ${what} on ${played.to} where it can simply be taken (${rw}).`,
          );
        }
        break;
      case "loses-material":
        if (reply?.move.captured) simple.push(`${cap(who.opp)} can win ${who.poss} ${NAME[reply.move.captured]} on ${reply.move.to}: ${rw}.`);
        break;
      case "misses-mate":
        simple.push(`${who.subj} missed a checkmate in ${Math.abs(before.mate ?? 0)}.`);
        break;
      case "misses-capture":
        if (bestPlay?.move.captured) simple.push(`${who.subj} missed a chance to win the ${NAME[bestPlay.move.captured]} on ${bestPlay.move.to}.`);
        break;
      case "allows-promotion":
        if (reply?.move.promotion) simple.push(`${cap(who.opp)} can turn a pawn into a ${NAME[reply.move.promotion]}: ${rw}.`);
        break;
      case "allows-check":
        simple.push(`${cap(who.opp)} can give check: ${rw}.`);
        break;
      case "ignored-threat": {
        const ig = ignoredThreat(m.fenBefore, m.fenAfter, played, m.color);
        if (ig)
          simple.push(
            `${cap(who.opp)} ${who.oppWas} threatening ${who.poss} ${NAME[ig.threat.piece]} on ${ig.threat.sq} (with the ${NAME[ig.threat.attacker]} on ${ig.threat.attackerSq}), and this move did not deal with it.`,
          );
        break;
      }
      case "trade-behind":
        simple.push(`${who.subj} traded pieces while behind in material, which helps ${who.opp}.`);
        break;
      case "line-loss": {
        const o = lineOutcome(m.fenAfter, after.pv ?? [], m.color);
        if (o) {
          const back = listPieces(o.enemyLost);
          simple.push(`After this move, the best play for ${who.opp} wins material: ${listPieces(o.moverLost)} lost${back === "nothing" ? "" : `, only ${back} won back`}.`);
        }
        break;
      }
      default: {
        if (reply) {
          const idea = firstAttackIdea(m.fenAfter, after.pv ?? [], other(m.color), i + 1);
          simple.push(`${cap(who.oppPoss)} best reply: ${rw}.${idea ? ` Later, ${plain(idea)}` : ""}`);
        }
      }
    }
    if (simple.length === 0) simple.push(`This move gave ${who.opp} an easier game.`);
    tip = TIPS[a.cls === "miss" ? "missed-chance" : (kind ?? "other")];
  }

  const mine = !viewer || m.color === viewer;
  const title = `${m.san} is ${CLASS_PHRASE[a.cls]}`;
  // The lead-in already says "Your opponent ...", so the first sentence after it says "They ...".
  const body = simple.slice(0, 3);
  if (!mine && body[0]) body[0] = body[0].replace(/^Your opponent /, "They ");
  const message = `${(mine ? LEAD_MINE : LEAD_OPPONENT)[a.cls]} ${body.join(" ")}`.trim();

  return { headline, lines, best, threat, kind, simple, tip, title, message };
}

interface WhyArgs {
  /** The best move, already played on a board (so `chess` is the position after it). */
  bestMove: { chess: Chess; move: Move };
  /** The move that was actually played, on a board after it. */
  playedMove: { chess: Chess; move: Move };
  fenBefore: string;
  /** Engine's best line from `fenBefore` (UCI). */
  pv: string[];
  color: "w" | "b";
  side: string;
  /** 0-based index of the move in the game. */
  index: number;
  before: PositionEval;
  after: PositionEval;
  playedSan: string;
  /** Win-probability points lost by the played move compared with the best move. */
  winLoss: number;
}

/** A concrete thing a move does. `tag` identifies it, so the best move and the played move can be compared. */
interface Feature {
  tag: string;
  /** Full sentence, used when only the best move has this feature. */
  text: string;
  /** Short verb phrase, used when both moves have it ("Both moves ..."). */
  both: string;
}

/** A piece of the mover's side that the opponent threatens to win. */
interface Threat {
  sq: string;
  piece: string;
  attackerSq: string;
  attacker: string;
}

const other = (c: "w" | "b"): "w" | "b" => (c === "w" ? "b" : "w");
/** Piece value for comparing attackers; a king can only capture undefended pieces, so it counts as very valuable. */
const attackValue = (type: string) => (type === "k" ? 99 : VALUE[type]);

/** Pieces of `color` that are attacked and either undefended or attacked by something cheaper. */
function threatsAgainst(chess: Chess, color: "w" | "b"): Threat[] {
  const enemy = other(color);
  const out: Threat[] = [];
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.color !== color || sq.type === "k") continue;
      const attackers = chess.attackers(sq.square, enemy);
      if (attackers.length === 0) continue;
      const weakest = attackers
        .map((s) => ({ s, type: chess.get(s)?.type ?? "p" }))
        .sort((x, y) => attackValue(x.type) - attackValue(y.type))[0];
      const defended = chess.attackers(sq.square, color).length > 0;
      if (!defended || attackValue(weakest.type) < VALUE[sq.type])
        out.push({ sq: sq.square, piece: sq.type, attackerSq: weakest.s, attacker: weakest.type });
    }
  }
  return out.sort((x, y) => VALUE[y.piece] - VALUE[x.piece]);
}

/** Same position, but with `color` to move (used to measure what a piece could do). Null if the position is illegal that way. */
function withTurn(fen: string, color: "w" | "b"): Chess | null {
  const parts = fen.split(" ");
  parts[1] = color;
  parts[3] = "-";
  try {
    return new Chess(parts.join(" "));
  } catch {
    return null;
  }
}

const mobility = (chess: Chess, square: string): number => {
  try {
    return chess.moves({ square: square as Square }).length;
  } catch {
    return 0;
  }
};

/**
 * If the move left a threat against one of the mover's pieces unanswered, describe it
 * ("It does not deal with the threat against the bishop on c4 ..."). Null if there was none.
 */
function ignoredThreat(fenBefore: string, fenAfter: string, move: Move, color: "w" | "b"): { text: string; threat: Threat } | null {
  const t0 = threatsAgainst(new Chess(fenBefore), color);
  const t1 = threatsAgainst(new Chess(fenAfter), color);
  for (const t of t0) {
    if (t.sq === move.from) continue; // that piece moved
    if (t1.some((x) => x.sq === t.sq))
      return {
        threat: t,
        text: `It does not deal with the threat against the ${NAME[t.piece]} on ${t.sq}: it is still attacked by the ${NAME[t.attacker]} on ${t.attackerSq}.`,
      };
  }
  return null;
}

/** What a single move does on the board in this position, independent of the engine's line. */
function featuresOf(move: Move, chess: Chess, fenBefore: string, color: "w" | "b", index: number): Feature[] {
  const enemy = other(color);
  const before = new Chess(fenBefore);
  const out: Feature[] = [];

  if (move.san.endsWith("+"))
    out.push({ tag: "check", text: "It gives check, so the opponent has to respond to the threat.", both: "give check" });

  // 1. A threat against our own pieces that the move answers.
  const t1 = threatsAgainst(chess, color);
  for (const t of threatsAgainst(before, color).slice(0, 2)) {
    const movedAway = t.sq === move.from;
    if (t1.some((x) => x.sq === (movedAway ? move.to : t.sq))) continue; // still threatened
    const name = NAME[t.piece];
    const att = NAME[t.attacker];
    let text: string;
    if (movedAway) text = `It moves the ${name} out of attack from the ${att} on ${t.attackerSq}.`;
    else if (move.to === t.attackerSq) text = `It captures the ${att} that was attacking the ${name} on ${t.sq}.`;
    else if (chess.attackers(t.sq as Square, color).includes(move.to))
      text = `It defends the ${name} on ${t.sq}, which was attacked by the ${att} on ${t.attackerSq}.`;
    else text = `It deals with the threat from the ${att} on ${t.attackerSq} against the ${name} on ${t.sq}.`;
    out.push({ tag: "answer:" + t.sq, text, both: `deal with the threat to the ${name} on ${t.sq}` });
  }

  // 2. Pieces the moved piece now protects (that were loose or under attack).
  // Protection of a piece that is under attack is worth saying; protection of a loose piece only when it is not on the back rank.
  const defendedAttacked: Feature[] = [];
  const defendedLoose: Feature[] = [];
  const backRankOf = color === "w" ? "1" : "8";
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.color !== color || sq.type === "k" || sq.square === move.to) continue;
      if (!chess.attackers(sq.square, color).includes(move.to)) continue; // not protected by the moved piece
      if (before.attackers(sq.square, color).includes(move.from)) continue; // it already protected it
      if (out.some((o) => o.tag === "answer:" + sq.square)) continue;
      const attacked = chess.attackers(sq.square, enemy).length > 0;
      const loose = before.attackers(sq.square, color).length === 0;
      if (!attacked && (!loose || sq.square[1] === backRankOf)) continue;
      const name = NAME[sq.type];
      (attacked ? defendedAttacked : defendedLoose).push({
        tag: "defend:" + sq.square,
        text: `It defends the ${name} on ${sq.square}${attacked ? ", which was under attack" : ", which had no protection"}.`,
        both: `defend the ${name} on ${sq.square}`,
      });
    }
  }

  // 3. What the moved piece attacks afterwards.
  const attacked: string[] = [];
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.color !== enemy || sq.type === "k" || sq.type === "p") continue;
      if (!chess.attackers(sq.square, color).includes(move.to)) continue;
      const undefended = chess.attackers(sq.square, enemy).length === 0;
      if (undefended || VALUE[sq.type] > VALUE[move.piece])
        attacked.push(`the ${NAME[sq.type]} on ${sq.square}${undefended ? " (which is undefended)" : ""}`);
    }
  }
  if (attacked.length > 0) {
    const list = attacked.slice(0, 2).join(" and ");
    out.push({ tag: "attack:" + list, text: `It attacks ${list}.`, both: `attack ${list}` });
  }
  out.push(...defendedAttacked.slice(0, 2));

  // 4. Lines it opens for our long-range pieces.
  const afterMover = withTurn(chess.fen(), color);
  if (afterMover) {
    let bestOpen: { sq: string; type: string; gain: number } | null = null;
    for (const row of chess.board()) {
      for (const sq of row) {
        if (!sq || sq.color !== color || sq.square === move.to) continue;
        if (sq.type !== "b" && sq.type !== "r" && sq.type !== "q") continue;
        if ([...defendedAttacked, ...defendedLoose].some((d) => d.tag === "defend:" + sq.square)) continue;
        const gain = mobility(afterMover, sq.square) - mobility(before, sq.square);
        if (gain >= 4 && (!bestOpen || gain > bestOpen.gain)) bestOpen = { sq: sq.square, type: sq.type, gain };
      }
    }
    if (bestOpen)
      out.push({
        tag: "opens:" + bestOpen.sq,
        text: `It opens up the ${NAME[bestOpen.type]} on ${bestOpen.sq}, which gets more room to move.`,
        both: `open up the ${NAME[bestOpen.type]} on ${bestOpen.sq}`,
      });
  }

  out.push(...defendedLoose.slice(0, 1));

  // 5. Castling, development and the center.
  if (move.isKingsideCastle() || move.isQueensideCastle()) {
    out.push({ tag: "castle", text: "Castling brings the king to safety and connects the rooks.", both: "castle" });
  } else if (index < 24 && !move.captured) {
    const backRank = color === "w" ? "1" : "8";
    if ((move.piece === "n" || move.piece === "b") && move.from[1] === backRank && move.to[1] !== backRank)
      out.push({
        tag: "develop",
        text: `It develops the ${NAME[move.piece]}, bringing another piece into the game.`,
        both: "develop a piece",
      });
    else if (move.piece === "p" && ["d4", "e4", "d5", "e5"].includes(move.to))
      out.push({
        tag: "center",
        text: "It takes a central square with a pawn, which gives the pieces more room.",
        both: "take a central square",
      });
  }
  return out;
}

/**
 * Why the engine's best move is better than the move that was played. Only things that differ from the
 * played move are listed (otherwise both moves would get the same text), plus what the engine's line shows
 * (forced mate, material won or sacrificed) and the evaluation after each move.
 */
function whyBest(a: WhyArgs): string[] {
  const { move, chess } = a.bestMove;
  const sign = a.color === "w" ? 1 : -1;
  const reasons: string[] = [];

  if (move.san.endsWith("#")) return ["It delivers checkmate."];

  // Forced mate in the engine's line.
  const moverMate = a.before.mate !== null ? sign * a.before.mate : 0;
  if (moverMate > 0) reasons.push("It starts a forced checkmate in " + moverMate + ".");

  // Material at the end of the engine's line. The line is cut off after a few moves, so only judge it
  // at a point where no capture is pending: an even number of plies whose last two moves are quiet.
  // (Otherwise a half-finished exchange would look like a sacrifice.)
  const sim = new Chess(a.fenBefore);
  const fens: string[] = [];
  const quiet: boolean[] = [];
  for (const uci of a.pv) {
    try {
      const mv = sim.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      fens.push(sim.fen());
      quiet.push(!mv.captured && !mv.promotion);
    } catch {
      break;
    }
  }
  let judged = 0;
  for (let n = fens.length; n >= 2; n--) {
    if (n % 2 === 0 && quiet[n - 1] && quiet[n - 2]) {
      judged = n;
      break;
    }
  }
  if (judged >= 2) {
    const net = material(fens[judged - 1], a.color) - material(a.fenBefore, a.color);
    if (net >= 2 && moverMate <= 0)
      reasons.push("In the engine's line it wins material: about " + plural(net, "point") + " up once the exchanges are over.");
    else if (net <= -2)
      reasons.push(
        "It gives up about " +
          plural(-net, "point") +
          " of material on purpose. The engine still rates the position as " +
          standing(sign * a.before.cp) +
          " for " +
          a.side +
          ", thanks to the activity or attack that follows.",
      );
    else if (move.captured && moverMate <= 0) reasons.push("The exchanges that follow come out even.");
  }

  // What the best move does that the played move does not.
  const bestF = featuresOf(move, chess, a.fenBefore, a.color, a.index);
  const playedTags = new Set(featuresOf(a.playedMove.move, a.playedMove.chess, a.fenBefore, a.color, a.index).map((f) => f.tag));
  for (const f of bestF) if (!playedTags.has(f.tag)) reasons.push(f.text);
  const shared = bestF.filter((f) => playedTags.has(f.tag));

  // Nothing concrete found so far: describe what the best line itself does, if it attacks something.
  const lineIdea = reasons.length === 0 ? firstAttackIdea(a.fenBefore, a.pv, a.color, a.index) : "";
  if (reasons.length === 0) {
    if (lineIdea) {
      const both = shared.length > 0 ? "Both moves " + shared.map((f) => f.both).join(" and ") + ". " : "";
      reasons.push(both + "The engine prefers " + move.san + " for what it leads to. In its line, " + lineIdea);
    } else if (shared.length > 0) {
      const both = "Both moves " + shared.map((f) => f.both).join(" and ") + ". ";
      reasons.push(
        a.winLoss < 5
          ? both + "The difference is small: the engine just prefers " + move.san + " slightly because of how the position develops from here (see the line below)."
          : both + "Still, the engine clearly prefers " + move.san + ". The reason is in how the position develops from here rather than in one single idea (see the line below).",
      );
    }
    else
      reasons.push(
        "There is no single tactic here; the engine prefers it because it leaves the position in the best shape over the next moves (see the line below).",
      );
  }

  reasons.push(
    "From " +
      a.side +
      "'s point of view the engine rates the position " +
      fmtFor(a.before, sign) +
      " after " +
      move.san +
      " and " +
      fmtFor(a.after, sign) +
      " after " +
      a.playedSan +
      ".",
  );

  return reasons.slice(0, 5);
}

/** Principal variation as numbered SAN, e.g. "12. Nf3 Nc6 13. Bb5", starting from `fen`. */
export function pvToSan(fen: string, pv: string[]): string {
  const chess = new Chess(fen);
  let number = Number(fen.split(" ")[5]) || 1;
  const parts: string[] = [];
  for (const uci of pv) {
    const whiteToMove = chess.turn() === "w";
    let move: Move;
    try {
      move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      break;
    }
    if (whiteToMove) parts.push(`${number}. ${move.san}`);
    else {
      parts.push(parts.length === 0 ? `${number}... ${move.san}` : move.san);
      number++;
    }
  }
  return parts.join(" ");
}
