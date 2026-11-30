"use client";

import { useEffect, useRef } from "react";
import type { MoveAnalysis, ParsedGame } from "@/types";
import ClassBadge from "./ClassBadge";

interface Props {
  game: ParsedGame;
  analysis: MoveAnalysis[] | null;
  ply: number;
  onSelect: (ply: number) => void;
}

export default function MoveList({ game, analysis, ply, onSelect }: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  // Keep the current move visible by scrolling only the list itself. (scrollIntoView would also scroll
  // the whole page, which on a phone pushes the board and buttons out of view while stepping.)
  useEffect(() => {
    const list = listRef.current;
    const el = activeRef.current;
    if (!list || !el) return;
    if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
  }, [ply]);

  const rows: number[] = [];
  for (let i = 0; i < game.moves.length; i += 2) rows.push(i);

  const cell = (i: number) => {
    const m = game.moves[i];
    if (!m) return <span />;
    const active = ply === i + 1;
    return (
      <button
        ref={active ? activeRef : undefined}
        onClick={() => onSelect(i + 1)}
        className={`flex items-center gap-1.5 rounded px-2 py-1 text-left text-sm ${
          active ? "bg-zinc-700" : "hover:bg-zinc-800"
        }`}
      >
        <span className="font-mono">{m.san}</span>
        {analysis && <ClassBadge cls={analysis[i].cls} size={16} />}
      </button>
    );
  };

  return (
    <div ref={listRef} className="relative max-h-64 overflow-y-auto rounded-lg border border-zinc-800 p-1 lg:max-h-[26rem]">
      {rows.map((i) => (
        <div key={i} className="grid grid-cols-[2rem_1fr_1fr] items-center">
          <span className="pl-1 text-xs text-zinc-500">{i / 2 + 1}.</span>
          {cell(i)}
          {cell(i + 1)}
        </div>
      ))}
    </div>
  );
}
