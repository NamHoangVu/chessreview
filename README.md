# Sjakkanalyse

Free, open post-game chess analysis that runs entirely in your browser. Paste a PGN or pick a recent game
from a Chess.com username, and get an engine evaluation graph, per-move classification, accuracy for both
players and the opening name. The UI is in Norwegian (bokmål). Analysis happens after the game, not live.

Not affiliated with or endorsed by Chess.com.

## Features

- Input: pasted PGN, or a Chess.com username (latest games from the public Published-Data API)
- Stockfish 19 (WASM, single-threaded "lite" build) in a Web Worker, configurable depth (default 16)
- Move classes by win-probability loss: Briljant, Beste, Bra, Unøyaktighet, Feil, Bom.
  "Briljant" is a best-move piece sacrifice that doesn't lose evaluation. Names and icons are original.
- Accuracy per player (Lichess-style formula), move-type counts, evaluation graph (click to jump)
- Best-move arrow, arrow-key navigation (← → Home End), flip board, mobile-friendly dark UI
- Opening names from the [Lichess chess-openings](https://github.com/lichess-org/chess-openings) dataset (CC0)

## Privacy

No data is stored on a server and there are no accounts. Analysis runs locally. The only network traffic is:

- `/api/chesscom`: a stateless pass-through to `api.chess.com/pub/...`, used only because browsers cannot
  set a `User-Agent` header (the Chess.com API asks clients to send one). Responses are cached for 5 minutes,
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
