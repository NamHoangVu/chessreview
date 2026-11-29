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
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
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
    <div className="max-h-64 overflow-y-auto rounded-lg border border-zinc-800 p-1 lg:max-h-[28rem]">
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
