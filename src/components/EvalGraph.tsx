"use client";

import { Area, AreaChart, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from "recharts";
import type { PositionEval } from "@/types";
import { t } from "@/lib/i18n";
import { winPercent } from "@/lib/classify";

interface Props {
  evals: PositionEval[];
  ply: number;
  onSelect: (ply: number) => void;
}

export default function EvalGraph({ evals, ply, onSelect }: Props) {
  // Plot win probability (centred on 0) so small edges are visible and mates don't flatten the graph.
  const data = evals.map((e, i) => ({ ply: i, pawns: winPercent(e.cp) - 50 }));
  // Gradient offset so the colour change sits exactly on the zero line.
  const max = Math.max(...data.map((d) => d.pawns));
  const min = Math.min(...data.map((d) => d.pawns));
  const zero = max <= 0 ? 0 : min >= 0 ? 1 : max / (max - min);
  return (
    <div>
      <div className="h-32 w-full cursor-pointer sm:h-40 lg:h-28">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            margin={{ top: 4, right: 4, bottom: 0, left: 4 }}
            onClick={(s) => {
              const idx = Number(s?.activeLabel);
              if (Number.isFinite(idx)) onSelect(idx);
            }}
          >
            <defs>
              {/* Split fill: light above the zero line (White ahead), dark below. */}
              <linearGradient id="evalFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset={zero} stopColor="#e5e7eb" stopOpacity={0.95} />
                <stop offset={zero} stopColor="#52525b" stopOpacity={0.95} />
              </linearGradient>
            </defs>
            <XAxis dataKey="ply" hide />
            <YAxis domain={[-50, 50]} hide />
            <ReferenceLine y={0} stroke="#71717a" />
            <ReferenceLine x={ply} stroke="#22d3ee" strokeWidth={2} />
            <Area
              type="monotone"
              dataKey="pawns"
              baseValue={0}
              stroke="#a1a1aa"
              fill="url(#evalFill)"
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-xs text-zinc-500">{t.graphHint}</p>
    </div>
  );
}
