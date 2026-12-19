# Chess Analysis

Free, open post-game chess analysis that runs entirely in your browser. Enter a Chess.com username, pick a recent game, and get an engine evaluation graph, per-move classification, accuracy for both
players and the opening name. Analysis happens after the game, not live.

Not affiliated with or endorsed by Chess.com.

![Demo: logging in with a username, opening a game and stepping through the analysis](docs/demo.gif)

*Demo with a public-domain game (Morphy vs. the Duke of Brunswick and Count Isouard, 1858) and made-up player names, not real Chess.com data.*

## What is this?

A tool for learning from your own games. After you have played a game on Chess.com, it tells you which moves were good and
which were not, and *why*, in plain language. Everything runs in your browser: the engine (Stockfish) analyses the game on your own
computer, and nothing is saved on a server.

## How it works

1. **Log in with your username.** Type your Chess.com username (no password; it only reads your public games). It is remembered in this browser.
2. **Pick a depth and a game.** Fast, Standard or Thorough (or Auto, based on your rating), then click one of your recent games.
3. **Wait a few seconds.** Stockfish analyses every position. A progress bar shows how far it has got.
4. **Step through the game** with ← → or by clicking a move or the graph. For each move you see:
   - a badge and coloured squares showing how good it was (Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder),
   - a speech bubble that explains the move in everyday language, with a tip, and technical details behind "Show details",
   - a red arrow for the opponent's threat after a Mistake or Blunder, or a green arrow for the best move; "Play best move" shows it on the board,
   - the evaluation bar, the evaluation graph, accuracy for both players, the opening name and a rough "played like" rating.
5. **Look for patterns.** The *Player profile* tab shows your record, ratings and openings. The *Coach* tab analyses your last games and
   tells you which kinds of mistakes cost you the most, with examples you can open on the board.


## Features

- "Login" without accounts: your Chess.com username is remembered in this browser (localStorage) so your recent games load automatically next time; "Log out" forgets it. Nothing is sent to a server.
- A tab bar under the title (Games, Player profile, Coach, and Current game while a game is open) is always available, so you can
  jump straight to the profile or the coach without closing the game; the game and the tabs keep their state while you switch.
- Input: a Chess.com username (latest games from the public Published-Data API); your own side is shown at the bottom of the board
- Stockfish 19 (WASM, single-threaded "lite" build) in a Web Worker. Choose Fast (depth 14), Standard (16) or Thorough (18), or leave it on Auto, which picks a level from your rating in each game (under 1000 Fast, 1000-1999 Standard, 2000+ Thorough). Rough times for a 40-move game on a desktop: 5 s, 20 s and 1 min.
- Move classes modelled on the categories Chess.com describes publicly: Brilliant, Great, Best, Excellent, Good,
  Book, Inaccuracy, Mistake, Miss and Blunder. Loss is measured in expected points (win probability, 0-1):
  Excellent up to 0.02, Good up to 0.05, Inaccuracy up to 0.10, Mistake up to 0.20, Blunder above that.
  Brilliant = a good piece sacrifice, Great = close to the only good move (the engine's second choice is much
  worse), Miss = the opponent just made a mistake and the move fails to take advantage of it, Book = known opening
  theory. Chess.com's exact algorithm is not public, and our expected points use the Lichess win% curve (not
  rating-dependent), so the special classes are approximations and numbers will differ somewhat. The badges are
  simple text symbols.
- For mistakes the explanation says what was lost: a piece left hanging, a trade made while behind in material, or what the opponent's best reply does. It follows the engine's line, so a protected piece that is simply traded is not reported as lost.
- Beginner-friendly by default: each move gets a short explanation in everyday language (moves written out in words, e.g.
  "pawn to b8, becoming a queen (check)", "you" and "your opponent" when the game is yours, and a one-line tip). The technical
  part (evaluation numbers, the engine's line) is hidden behind "Show details".
- Explanations are specific to the position: they say which piece a move defends, which threat it answers or ignores, what it attacks and which line it opens, based on who attacks and defends what before and after the move.
- A written explanation for every move (why it was good or bad: hung pieces, allowed or missed mates, material won, book moves), generated locally from the engine evaluation and chess rules; no AI service involved
- Coach tab: pick a time control (Rapid by default, so very fast games do not distort the picture; the latest 100 games are available) and analyse your last 5, 10 or 20 games of that kind (fast level, depth 14, about 8 s per game, in your browser) and looks for
  patterns in your mistakes: the kinds of mistakes that cost the most winning chances (pieces left hanging, threats ignored,
  checkmate allowed, trades made while behind, chances to punish missed, quiet slips), how you do in the opening, middlegame
  and endgame, and habits such as errors under time pressure (from the PGN clock times), a second mistake right after a first,
  and winning positions that were not converted. Each leak has a tip and examples you can open on the board. With only a few
  games the patterns can be coincidence, so the tab says so.
- Player profile tab: all-time games and record per time control, current and best rating, results over the last ~300 games (as White / Black), most played openings with win rates, how games were won or lost, rating trend and a few takeaways. Everything is computed in your browser from public Chess.com data.
- "Play best move" button: for any move where a better one existed (Good, Inaccuracy, Mistake, Miss, Blunder), one click takes the move back and plays the best move so you can see it; arrow keys return to the real game. The best line is shown as text too.
- Ratings: each player's rating (from the PGN) next to their name, plus a rough "Played like" estimate from average centipawn loss (elo = 3100 * exp(-0.01 * ACPL)). The estimate is an uncalibrated rule of thumb, not an official rating.
- Why the best move is best: a short text based on the move itself (check, capture, attack, castling, development) and the engine's line (forced mate, material won), plus the evaluation after the best move versus the move played.
- Accuracy per player (Lichess-style formula), move-type counts, evaluation graph (click to jump)
- Moves that throw away a lot of material while the position is already winning (for example not taking a free queen) are not rated Best or Excellent: the win-probability curve is flat there, so the raw evaluation drop is used as well (300 centipawns or more = Good, 700 or more = Inaccuracy).
- A badge on the square each move ended on shows its class (Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder).
- An evaluation bar next to the board shows who is ahead and updates as you step through the game (it flips with the board).
- Best-move arrow, arrow-key navigation (← → Home End), mobile-friendly dark UI
- The opening line above the graph shows the opening reached so far (like on Chess.com) and updates as you step through the game; after the game leaves known theory it keeps the last name.
- A "Learn about it" link next to the opening opens that opening on Lichess (every opening in the dataset has a page there).
- Opening names from the [Lichess chess-openings](https://github.com/lichess-org/chess-openings) dataset (CC0)

## Privacy

No data is stored on a server and there are no accounts. Analysis runs locally. The only network traffic is:

- `/api/chesscom` and `/api/chesscom/profile`: stateless pass-throughs to `api.chess.com/pub/...`, used only because browsers cannot
  set a `User-Agent` header (the Chess.com API asks clients to send one). Responses are cached for 1 minute (the Refresh button bypasses the cache),
  upstream requests are sequential, and the client throttles its own calls. Nothing is logged or stored.
- `/openings.json` and `/stockfish/*`: static files.

Only the public Chess.com Published-Data API is used. No scraping.

## Development

```bash
npm install
npm run dev        # http://localhost:3000
npm run build
```

The engine files are committed under `public/stockfish`. To refresh them or the openings data:

```bash
node scripts/copy-stockfish.mjs     # copies the Stockfish build from node_modules
node scripts/build-openings.mjs     # rebuilds public/openings.json from the Lichess dataset
```

## Deploy

Push to GitHub and import the repo on [Vercel](https://vercel.com) (free Hobby plan). No environment variables
or special headers are needed, because the single-threaded engine does not require cross-origin isolation.

## License

This project is licensed under the **GNU General Public License v3.0** (see [LICENSE](LICENSE)).
It bundles [Stockfish.js](https://github.com/nmrugg/stockfish.js) (GPL-3.0), a WebAssembly port of
[Stockfish](https://stockfishchess.org), so the combined work must be distributed under the GPL as well.
The corresponding source for the bundled engine is available from the Stockfish.js repository and the
`stockfish` npm package.

Opening data: Lichess chess-openings, CC0.
