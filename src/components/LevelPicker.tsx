"use client";

import { AUTO_HINT, PRESETS, type Level } from "@/lib/depth";
import { t } from "@/lib/i18n";

const OPTIONS: { value: Level; label: string }[] = [
  { value: "auto", label: t.levelAuto },
  { value: "fast", label: PRESETS.fast.label },
  { value: "standard", label: PRESETS.standard.label },
  { value: "thorough", label: PRESETS.thorough.label },
];

export default function LevelPicker({ level, onLevel }: { level: Level; onLevel: (l: Level) => void }) {
  const hint = level === "auto" ? AUTO_HINT : PRESETS[level].hint;
  return (
    <div className="space-y-2 text-sm">
      <div className="text-zinc-300">{t.analysisLevel}</div>
      <div role="radiogroup" aria-label={t.analysisLevel} className="inline-flex flex-wrap overflow-hidden rounded-lg border border-zinc-700">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={level === o.value}
            onClick={() => onLevel(o.value)}
            className={`px-3 py-1.5 ${level === o.value ? "bg-emerald-600 text-white" : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-zinc-500">{hint}</p>
      <p className="text-xs text-zinc-600">{t.levelTimeNote}</p>
    </div>
  );
}
