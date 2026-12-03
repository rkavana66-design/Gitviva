"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

const STEPS: { label: string; seconds: number }[] = [
  { label: "Resolving repository", seconds: 1.2 },
  { label: "Fetching last 25 commits", seconds: 2.5 },
  { label: "Pulling diffs and patches", seconds: 4 },
  { label: "Scanning for secrets", seconds: 1.5 },
  { label: "Parsing AST (functions, classes, imports)", seconds: 3.5 },
  { label: "Scoring engineering authenticity", seconds: 1.5 },
  { label: "Drafting README and resume bullets", seconds: 5 },
  { label: "Generating commit-grounded viva", seconds: 60 },
];

export function AnalysisTerminal({ target }: { target: string }) {
  const [step, setStep] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const tick = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    if (step >= STEPS.length - 1) return;
    const t = setTimeout(() => setStep((s) => s + 1), STEPS[step].seconds * 1000);
    return () => clearTimeout(t);
  }, [step]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="mx-auto w-full max-w-2xl overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/70 text-left shadow-2xl backdrop-blur-xl"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
        <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
        <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
        <span className="ml-2 truncate font-mono text-xs text-zinc-500">gitviva analyze {target}</span>
        <span className="ml-auto font-mono text-xs tabular-nums text-zinc-500">{elapsed}s</span>
      </div>
      <ul className="space-y-2 p-4 font-mono text-sm">
        <AnimatePresence initial={false}>
          {STEPS.slice(0, step + 1).map((s, i) => {
            const done = i < step;
            return (
              <motion.li key={s.label} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-2.5">
                {done ? <Check className="h-4 w-4 text-emerald-400" /> : <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />}
                <span className={done ? "text-zinc-500" : "text-zinc-100"}>{s.label}{done ? "" : "…"}</span>
              </motion.li>
            );
          })}
        </AnimatePresence>
        <li className="text-emerald-400">
          <span className="cursor">▍</span>
        </li>
      </ul>
      <div className="h-0.5 w-full bg-white/5">
        <motion.div
          className="h-full origin-left bg-gradient-to-r from-emerald-400 to-cyan-400"
          animate={{ scaleX: (step + 1) / STEPS.length }}
          transition={{ duration: 0.6, ease: "easeOut" }}
        />
      </div>
      <p className="px-4 py-2 text-[11px] text-zinc-600">Large repositories and cold-started servers can take up to a minute.</p>
    </motion.div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="mx-auto mt-8 grid w-full max-w-4xl grid-cols-1 gap-4 sm:grid-cols-3" aria-hidden>
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton h-28 rounded-2xl border border-white/10 bg-zinc-900/60" style={{ animationDelay: `${i * 0.15}s` }} />
      ))}
      <div className="skeleton h-40 rounded-2xl border border-white/10 bg-zinc-900/60 sm:col-span-3" />
    </div>
  );
}
