"use client";

import { motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, FileCheck2, GitCommitHorizontal, Info, KeyRound, ShieldAlert, Users, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fadeUp, stagger } from "@/lib/motion";
import type { AnalysisResult, Severity } from "@/lib/types";
import GlassCard from "./GlassCard";
import ScoreRing from "./ScoreRing";

const SEVERITY: Record<Severity, { icon: ReactNode; ring: string; text: string }> = {
  critical: { icon: <ShieldAlert className="h-4 w-4" />, ring: "border-rose-400/30 bg-rose-500/10", text: "text-rose-300" },
  warning: { icon: <AlertTriangle className="h-4 w-4" />, ring: "border-amber-400/30 bg-amber-500/10", text: "text-amber-300" },
  info: { icon: <Info className="h-4 w-4" />, ring: "border-sky-400/20 bg-sky-500/10", text: "text-sky-300" },
  good: { icon: <CheckCircle2 className="h-4 w-4" />, ring: "border-emerald-400/30 bg-emerald-500/10", text: "text-emerald-300" },
};

const tooltipStyle = {
  contentStyle: { background: "rgba(24,24,27,0.96)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, color: "#e4e4e7", fontSize: 12 },
  labelStyle: { color: "#a1a1aa" },
  cursor: { fill: "rgba(255,255,255,0.04)" },
};
const axis = { tick: { fill: "#71717a", fontSize: 11 }, axisLine: { stroke: "rgba(255,255,255,0.1)" }, tickLine: false } as const;

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <GlassCard className="p-4">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-white">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-zinc-500">{sub}</p>}
    </GlassCard>
  );
}

const fmt = (n: number) => n.toLocaleString();
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export default function ForensicsPanel({ data }: { data: AnalysisResult }) {
  const { score, window: win, hygiene } = data;
  const adds = data.commits.reduce((s, c) => s + c.additions, 0);
  const dels = data.commits.reduce((s, c) => s + c.deletions, 0);
  const churn = data.commits.map((c) => ({ name: c.short, additions: c.additions, deletions: c.deletions }));
  const checks: [string, boolean][] = [
    ["README.md", hygiene.readme],
    [hygiene.dependency_file ?? "Dependency manifest", hygiene.dependency_manifest],
    [".gitignore", hygiene.gitignore],
    [`Tests${hygiene.test_files ? ` (${hygiene.test_files})` : ""}`, hygiene.tests],
    ["No .env committed", !hygiene.env_committed],
    ["No exposed secrets", hygiene.secrets.length === 0],
  ];

  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-4">
      {data.warnings.map((w) => (
        <motion.p key={w} variants={fadeUp} className="rounded-xl border border-amber-400/20 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-200">{w}</motion.p>
      ))}

      <div className="grid gap-4 lg:grid-cols-3">
        <GlassCard className="flex flex-col items-center p-6 text-center lg:row-span-2">
          <p className="mb-4 text-xs uppercase tracking-widest text-zinc-500">Engineering Authenticity</p>
          <ScoreRing value={score.total} size={176} stroke={12} caption="/ 100" />
          <p className="mt-4 text-lg font-semibold text-white">{score.label}</p>
          <p className="mt-1 text-sm text-zinc-400">{score.summary}</p>
          <p className="mt-3 text-[11px] text-zinc-600">A heuristic signal, not proof. Use it to guide the viva.</p>
        </GlassCard>

        <GlassCard className="p-5 lg:col-span-2">
          <p className="mb-4 text-sm font-medium text-white">Score breakdown</p>
          <ul className="space-y-3">
            {score.components.map((c) => (
              <li key={c.key}>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-zinc-300">{c.label}</span>
                  <span className="font-mono text-xs tabular-nums text-zinc-400">{c.score} / {c.max}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/5">
                  <motion.div
                    className="h-full origin-left rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                    initial={{ scaleX: 0 }} animate={{ scaleX: c.max ? c.score / c.max : 0 }}
                    transition={{ duration: 0.9, ease: "easeOut", delay: 0.2 }}
                  />
                </div>
                <p className="mt-1 text-xs text-zinc-500">{c.detail}</p>
              </li>
            ))}
          </ul>
        </GlassCard>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:col-span-2">
          <Stat label="Commits analyzed" value={String(win.analyzed)} sub={win.total_commits ? `of ${fmt(win.total_commits)} total` : undefined} />
          <Stat label="Active days" value={String(win.active_days)} sub={`${win.span_hours.toFixed(1)} h span`} />
          <Stat label="Lines added" value={`+${fmt(adds)}`} />
          <Stat label="Lines removed" value={`−${fmt(dels)}`} />
        </div>
      </div>

      <GlassCard className="p-5">
        <p className="mb-3 text-sm font-medium text-white">Findings</p>
        {data.flags.length === 0 ? (
          <p className="text-sm text-zinc-500">No notable findings.</p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {data.flags.map((f, i) => {
              const s = SEVERITY[f.severity];
              return (
                <li key={`${f.title}-${i}`} className={`flex gap-3 rounded-xl border p-3 ${s.ring}`}>
                  <span className={`mt-0.5 ${s.text}`}>{s.icon}</span>
                  <div>
                    <p className={`text-sm font-medium ${s.text}`}>{f.title}</p>
                    <p className="mt-0.5 text-xs text-zinc-400">{f.detail}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </GlassCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <GlassCard className="p-5">
          <p className="mb-3 text-sm font-medium text-white">Lines changed per commit <span className="text-xs font-normal text-zinc-500">(oldest → newest)</span></p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={churn} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="name" {...axis} interval="preserveStartEnd" />
                <YAxis {...axis} />
                <Tooltip {...tooltipStyle} />
                <Bar dataKey="additions" stackId="a" fill="#34d399" radius={[0, 0, 0, 0]} isAnimationActive />
                <Bar dataKey="deletions" stackId="a" fill="#fb7185" radius={[3, 3, 0, 0]} isAnimationActive />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
        <GlassCard className="p-5">
          <p className="mb-3 text-sm font-medium text-white">Commit frequency</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.daily} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="freq" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.5} />
                    <stop offset="100%" stopColor="#22d3ee" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="day" {...axis} tickFormatter={(d: string) => d.slice(5)} />
                <YAxis {...axis} allowDecimals={false} />
                <Tooltip {...tooltipStyle} />
                <Area type="monotone" dataKey="commits" stroke="#22d3ee" strokeWidth={2} fill="url(#freq)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <GlassCard className="p-5">
          <p className="mb-3 flex items-center gap-2 text-sm font-medium text-white"><Users className="h-4 w-4 text-zinc-500" /> Contributors</p>
          <ul className="space-y-3">
            {data.contributors.map((c) => (
              <li key={c.name}>
                <div className="flex justify-between text-sm"><span className="truncate text-zinc-300">{c.name}</span><span className="font-mono text-xs text-zinc-500">{c.commits} commits · {Math.round(c.share * 100)}%</span></div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/5">
                  <motion.div className="h-full origin-left rounded-full bg-cyan-400" initial={{ scaleX: 0 }} animate={{ scaleX: c.share }} transition={{ duration: 0.8, ease: "easeOut" }} />
                </div>
              </li>
            ))}
          </ul>
        </GlassCard>
        <GlassCard className="p-5">
          <p className="mb-3 flex items-center gap-2 text-sm font-medium text-white"><FileCheck2 className="h-4 w-4 text-zinc-500" /> Repository hygiene</p>
          <ul className="grid grid-cols-2 gap-2">
            {checks.map(([label, ok]) => (
              <li key={label} className="flex items-center gap-2 text-sm text-zinc-300">
                {ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : <XCircle className="h-4 w-4 shrink-0 text-rose-400" />}
                <span className="truncate">{label}</span>
              </li>
            ))}
          </ul>
          {hygiene.secrets.length > 0 && (
            <div className="mt-4 space-y-1.5 border-t border-white/10 pt-3">
              {hygiene.secrets.map((s, i) => (
                <p key={`${s.file}-${i}`} className="flex items-center gap-2 font-mono text-xs text-rose-300"><KeyRound className="h-3.5 w-3.5" />{s.kind} · {s.file} · {s.preview}</p>
              ))}
            </div>
          )}
        </GlassCard>
      </div>

      <GlassCard glow={false} className="p-5">
        <p className="mb-3 flex items-center gap-2 text-sm font-medium text-white"><GitCommitHorizontal className="h-4 w-4 text-zinc-500" /> Commit timeline <span className="text-xs font-normal text-zinc-500">(newest first)</span></p>
        <motion.ul variants={stagger} className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
          {[...data.commits].reverse().map((c) => (
            <motion.li key={c.sha} variants={fadeUp} className="rounded-xl border border-white/5 bg-white/[0.02] p-3 transition-colors hover:border-emerald-400/20">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <a href={`${data.repo.url}/commit/${c.sha}`} target="_blank" rel="noreferrer" className="font-mono text-xs text-emerald-400 hover:underline">{c.short}</a>
                <span className="min-w-0 flex-1 truncate text-sm text-zinc-200">{c.message}</span>
                <span className="font-mono text-xs"><span className="text-emerald-400">+{fmt(c.additions)}</span> <span className="text-rose-400">−{fmt(c.deletions)}</span></span>
              </div>
              <p className="mt-1 text-xs text-zinc-500">{c.author} · {when(c.date)} · {c.files_changed} file{c.files_changed === 1 ? "" : "s"}</p>
              {(c.tags.length > 0 || c.touched.length > 0) && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {c.tags.map((t) => (
                    <span key={t} className={`rounded-md px-1.5 py-0.5 text-[10px] ${t === "bulk" ? "bg-rose-500/15 text-rose-300" : t === "generic-message" ? "bg-amber-500/15 text-amber-300" : "bg-sky-500/15 text-sky-300"}`}>{t}</span>
                  ))}
                  {c.touched.slice(0, 4).map((t) => (
                    <span key={`${t.file}-${t.name}`} className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">{t.kind === "added" ? "+" : "~"} {t.name}</span>
                  ))}
                </div>
              )}
            </motion.li>
          ))}
        </motion.ul>
      </GlassCard>
    </motion.div>
  );
}
