import type { PositionEval } from "@/types";

/** Large centipawn value used to represent forced mates. */
export const MATE_CP = 10000;

const ENGINE_URL = "/stockfish/stockfish-19-lite-single.js";

interface Pending {
  fen: string;
  depth: number;
  resolve: (e: PositionEval) => void;
  reject: (err: Error) => void;
  last: { cp: number; mate: number | null; depth: number; pv: string[] } | null;
}

/**
 * Minimal UCI wrapper around the Stockfish WASM worker.
 * Positions are analysed one at a time; scores are normalised to White's view.
 */
export class StockfishClient {
  private worker: Worker;
  private ready: Promise<void>;
  private pending: Pending | null = null;
  private lineWaiters: ((line: string) => boolean)[] = [];

  constructor() {
    this.worker = new Worker(ENGINE_URL);
    this.worker.onmessage = (ev: MessageEvent) => this.onLine(String(ev.data));
    this.worker.onerror = (ev) => {
      this.pending?.reject(new Error(ev.message || "engine error"));
      this.pending = null;
    };
    this.ready = this.init();
  }

  private waitFor(pred: (line: string) => boolean): Promise<void> {
    return new Promise((resolve) => {
      this.lineWaiters.push((line) => {
        if (pred(line)) {
          resolve();
          return true;
        }
        return false;
      });
    });
  }

  private async init() {
    const uciok = this.waitFor((l) => l === "uciok");
    this.worker.postMessage("uci");
    await uciok;
    this.worker.postMessage("setoption name Threads value 1");
    this.worker.postMessage("setoption name Hash value 32");
    const ready = this.waitFor((l) => l === "readyok");
    this.worker.postMessage("isready");
    await ready;
  }

  private onLine(line: string) {
    this.lineWaiters = this.lineWaiters.filter((w) => !w(line));

    const p = this.pending;
    if (!p) return;

    if (line.startsWith("info ") && line.includes(" score ") && !line.includes("lowerbound") && !line.includes("upperbound")) {
      const depth = Number(/ depth (\d+)/.exec(line)?.[1] ?? 0);
      const cpM = / score cp (-?\d+)/.exec(line);
      const mateM = / score mate (-?\d+)/.exec(line);
      const whiteSign = p.fen.split(" ")[1] === "b" ? -1 : 1;
      const pvAt = line.indexOf(" pv ");
      const pv = pvAt >= 0 ? line.slice(pvAt + 4).trim().split(" ").slice(0, 8) : (p.last?.pv ?? []);
      if (mateM) {
        const m = Number(mateM[1]) * whiteSign;
        p.last = { cp: Math.sign(m) * (MATE_CP - Math.abs(m)), mate: m, depth, pv };
      } else if (cpM) {
        p.last = { cp: Number(cpM[1]) * whiteSign, mate: null, depth, pv };
      }
    } else if (line.startsWith("bestmove")) {
      const best = line.split(" ")[1];
      this.pending = null;
      p.resolve({
        cp: p.last?.cp ?? 0,
        mate: p.last?.mate ?? null,
        bestUci: best && best !== "(none)" ? best : null,
        pv: p.last?.pv ?? [],
        depth: p.last?.depth ?? p.depth,
      });
    }
  }

  /** Analyse a single position to a fixed depth. */
  async analyse(fen: string, depth: number): Promise<PositionEval> {
    await this.ready;
    if (this.pending) throw new Error("engine busy");
    return new Promise<PositionEval>((resolve, reject) => {
      this.pending = { fen, depth, resolve, reject, last: null };
      this.worker.postMessage(`position fen ${fen}`);
      this.worker.postMessage(`go depth ${depth}`);
    });
  }

  terminate() {
    this.pending?.reject(new Error("terminated"));
    this.pending = null;
    this.worker.terminate();
  }
}
