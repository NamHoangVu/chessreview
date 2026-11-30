"use client";

import { useEffect, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChessComError, fetchProfile, type ProfileData } from "@/lib/chesscom";
import { loadOpeningMap } from "@/lib/openings";
import { computeStats, scorePct, type OpeningStat, type PlayerStats, type Tally } from "@/lib/playerStats";
import { t } from "@/lib/i18n";

const REASON_LABEL: Record<string, string> = {
  checkmated: "Checkmate",
  resigned: "Resignation",
  timeout: "Time",
  abandoned: "Abandoned",
};

const date = (unix: number) => new Date(unix * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Stacked win / draw / loss bar. */
function ResultBar({ tally }: { tally: Tally }) {
  if (!tally.games) return <div className="h-2 rounded bg-zinc-800" />;
  const w = (n: number) => `${(n / tally.games) * 100}%`;
  return (
    <div className="flex h-2 overflow-hidden rounded bg-zinc-800" title={`${tally.win} / ${tally.draw} / ${tally.loss}`}>
      <div className="bg-emerald-500" style={{ width: w(tally.win) }} />
      <div className="bg-zinc-500" style={{ width: w(tally.draw) }} />
      <div className="bg-red-500" style={{ width: w(tally.loss) }} />
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 rounded-lg border border-zinc-800 p-3">
      <h3 className="text-sm font-medium text-zinc-300">{title}</h3>
      {children}
    </section>
  );
}

function OpeningTable({ rows }: { rows: OpeningStat[] }) {
  if (rows.length === 0) return <p className="text-sm text-zinc-500">{t.profile.noData}</p>;
  return (
    <ul className="space-y-2">
      {rows.slice(0, 6).map((o) => (
        <li key={o.name} className="space-y-1 text-sm">
          <div className="flex justify-between gap-2">
            <span className="min-w-0 truncate">{o.name}</span>
            <span className="shrink-0 text-zinc-400">
              {o.games} · {Math.round(o.score)}%
            </span>
          </div>
          <ResultBar tally={o} />
        </li>
      ))}
    </ul>
  );
}

function ReasonList({ reasons }: { reasons: Record<string, number> }) {
  const entries = Object.entries(reasons).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return <p className="text-sm text-zinc-500">{t.profile.noData}</p>;
  const total = entries.reduce((n, [, v]) => n + v, 0);
  return (
    <ul className="space-y-1 text-sm">
      {entries.map(([k, v]) => (
        <li key={k} className="flex justify-between">
          <span>{REASON_LABEL[k] ?? cap(k)}</span>
          <span className="text-zinc-400">
            {v} ({Math.round((v / total) * 100)}%)
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function PlayerProfile({ username }: { username: string }) {
  const [data, setData] = useState<ProfileData | null>(null);
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [profile, openings] = await Promise.all([fetchProfile(username), loadOpeningMap()]);
        if (cancelled) return;
        setData(profile);
        setStats(computeStats(username, profile.games, openings));
      } catch (err) {
        if (!cancelled) setError(err instanceof ChessComError && err.kind === "not_found" ? t.userNotFound : t.fetchError);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [username]);

  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!data || !stats) return <p className="text-sm text-zinc-400">{t.profile.loading}</p>;
  if (stats.sample === 0) return <p className="text-sm text-zinc-400">{t.noGames}</p>;

  const allTime = Object.entries(data.stats);
  const allTimeGames = allTime.reduce((n, [, s]) => n + s.win + s.loss + s.draw, 0);

  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-400">
        <span className="font-semibold text-zinc-200">
          {data.profile.title ? `${data.profile.title} ` : ""}
          {data.user}
        </span>
        {data.profile.joined ? ` · ${t.profile.joined} ${new Date(data.profile.joined * 1000).getFullYear()}` : ""}
        {allTimeGames > 0 ? ` · ${allTimeGames.toLocaleString("en-GB")} ${t.profile.gamesAllTime}` : ""}
      </p>

      {allTime.length > 0 && (
        <Card title={t.profile.ratings}>
          <table className="w-full text-sm">
            <thead className="text-zinc-500">
              <tr>
                <th className="text-left font-normal">{t.profile.timeControl}</th>
                <th className="text-right font-normal">{t.profile.rating}</th>
                <th className="text-right font-normal">{t.profile.best}</th>
                <th className="text-right font-normal">{t.profile.games}</th>
                <th className="text-right font-normal">{t.profile.winRate}</th>
              </tr>
            </thead>
            <tbody>
              {allTime.map(([tc, s]) => {
                const n = s.win + s.loss + s.draw;
                return (
                  <tr key={tc} className="border-t border-zinc-800">
                    <td className="py-1">{cap(tc)}</td>
                    <td className="text-right tabular-nums">{s.rating ?? "–"}</td>
                    <td className="text-right tabular-nums text-zinc-400">{s.best ?? "–"}</td>
                    <td className="text-right tabular-nums">{n.toLocaleString("en-GB")}</td>
                    <td className="text-right tabular-nums">{n ? `${Math.round((s.win / n) * 100)}%` : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      <Card title={`${t.profile.recent} (${stats.sample} ${t.profile.games.toLowerCase()}, ${date(stats.from)} – ${date(stats.to)})`}>
        <div className="grid grid-cols-3 gap-3 text-center">
          {(
            [
              [t.profile.overall, stats.total],
              [t.profile.asWhite, stats.white],
              [t.profile.asBlack, stats.black],
            ] as const
          ).map(([label, tally]) => (
            <div key={label} className="space-y-1">
              <div className="text-xs text-zinc-400">{label}</div>
              <div className="text-xl font-semibold">{Math.round(scorePct(tally))}%</div>
              <ResultBar tally={tally} />
              <div className="text-xs text-zinc-500">
                {tally.win}W {tally.draw}D {tally.loss}L
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-zinc-400">
          <span className="flex items-center gap-1">
            {t.profile.form}:
            {stats.form.map((o, i) => (
              <span
                key={i}
                title={o}
                className={`inline-block h-3 w-3 rounded-sm ${o === "win" ? "bg-emerald-500" : o === "loss" ? "bg-red-500" : "bg-zinc-500"}`}
              />
            ))}
          </span>
          {stats.avgOpponentRating && (
            <span>
              {t.profile.avgOpponent}: {stats.avgOpponentRating}
            </span>
          )}
        </div>
        <p className="text-xs text-zinc-500">{t.profile.scoreHint}</p>
      </Card>

      {stats.insights.length > 0 && (
        <Card title={t.profile.insights}>
          <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-300">
            {stats.insights.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Card title={t.profile.openingsWhite}>
          <OpeningTable rows={stats.openingsWhite} />
        </Card>
        <Card title={t.profile.openingsBlack}>
          <OpeningTable rows={stats.openingsBlack} />
        </Card>
        <Card title={t.profile.howLost}>
          <ReasonList reasons={stats.lossReasons} />
        </Card>
        <Card title={t.profile.howWon}>
          <ReasonList reasons={stats.winReasons} />
        </Card>
      </div>

      {stats.ratingSeries.length > 1 && (
        <Card title={`${t.profile.ratingTrend} (${cap(stats.ratingTimeClass ?? "")})`}>
          <div className="h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={stats.ratingSeries} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="#27272a" vertical={false} />
                <XAxis
                  dataKey="time"
                  type="number"
                  scale="time"
                  domain={["dataMin", "dataMax"]}
                  tickFormatter={(v: number) => new Date(v * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                  stroke="#71717a"
                  fontSize={11}
                  minTickGap={40}
                />
                <YAxis
                  domain={[(min: number) => Math.floor(min - 20), (max: number) => Math.ceil(max + 20)]}
                  stroke="#71717a"
                  fontSize={11}
                  width={40}
                />
                <Tooltip
                  contentStyle={{ background: "#18181b", border: "1px solid #3f3f46", fontSize: 12 }}
                  labelFormatter={(v) => date(Number(v))}
                />
                <Line type="monotone" dataKey="rating" stroke="#22d3ee" dot={false} strokeWidth={2} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
    </div>
  );
}
