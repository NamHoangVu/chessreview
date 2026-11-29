// Copies the single-threaded "lite" Stockfish build into /public so it can be
// loaded as a Web Worker. Needs no cross-origin isolation, so it works on Vercel.
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public/stockfish", { recursive: true });
for (const f of ["stockfish-19-lite-single.js", "stockfish-19-lite-single.wasm"]) {
  copyFileSync(`node_modules/stockfish/bin/${f}`, `public/stockfish/${f}`);
}
copyFileSync("node_modules/stockfish/Copying.txt", "public/stockfish/Copying.txt");
console.log("Stockfish copied to public/stockfish");
