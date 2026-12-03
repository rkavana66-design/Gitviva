"use client";

import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, GitCommitHorizontal, Github, Loader2, ShieldCheck, Sparkles, Terminal } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import ScoreRing from "./ScoreRing";

interface FloatingHeroProps {
  onAnalyze: (url: string) => void;
  loading: boolean;
  error: string | null;
}

const EXAMPLES = ["https://github.com/pallets/flask", "https://github.com/karpathy/nanoGPT", "https://github.com/tiangolo/fastapi"];

function Float({ children, delay = 0, duration = 6 }: { children: ReactNode; delay?: number; duration?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className="will-change-transform"
      animate={reduce ? undefined : { y: [-8, 8, -8] }}
      transition={{ duration, delay, repeat: Infinity, ease: "easeInOut" }}
    >
      {children}
    </motion.div>
  );
}

function Slot({ className, delay, children }: { className: string; delay: number; children: ReactNode }) {
  return (
    <motion.div
      aria-hidden
      className={`pointer-events-none absolute hidden lg:block ${className}`}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay, duration: 0.6, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}

export default function FloatingHero({ onAnalyze, loading, error }: FloatingHeroProps) {
  const reduce = useReducedMotion();
  const [url, setUrl] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (url.trim() && !loading) onAnalyze(url.trim());
  };

  return (
    <section className="relative isolate overflow-hidden px-6 pb-16 pt-24 sm:pt-32">
      <div className="bg-mesh absolute inset-0 -z-10" />
      <div className="bg-grid absolute inset-0 -z-10" />
      <motion.div
        aria-hidden
        className="absolute left-1/2 top-0 -z-10 h-[420px] w-[720px] -translate-x-1/2 rounded-full will-change-transform"
        style={{ background: "radial-gradient(closest-side, rgba(16,185,129,0.22), transparent)" }}
        animate={reduce ? undefined : { opacity: [0.5, 0.9, 0.5], scale: [1, 1.08, 1] }}
        transition={{ duration: 9, repeat: Infinity, ease: "easeInOut" }}
      />

      <Slot className="left-[6%] top-28" delay={0.4}>
        <Float duration={6}>
          <div className="flex items-center gap-2 rounded-full border border-emerald-400/30 bg-zinc-900/70 px-3.5 py-2 text-xs text-emerald-300 backdrop-blur-xl">
            <ShieldCheck className="h-4 w-4" /> Authenticity 87 / 100
          </div>
        </Float>
      </Slot>
      <Slot className="right-[7%] top-24" delay={0.55}>
        <Float duration={7} delay={0.8}>
          <div className="flex items-center gap-2 rounded-full border border-cyan-400/30 bg-zinc-900/70 px-3.5 py-2 text-xs text-cyan-300 backdrop-blur-xl">
            <Sparkles className="h-4 w-4" /> AST parsed · 42 functions
          </div>
        </Float>
      </Slot>
      <Slot className="left-[4%] top-[360px]" delay={0.7}>
        <Float duration={8} delay={0.3}>
          <div className="w-64 rounded-2xl border border-white/10 bg-zinc-900/70 p-3.5 backdrop-blur-xl">
            <div className="mb-2 flex items-center gap-2 text-[11px] text-zinc-500">
              <GitCommitHorizontal className="h-3.5 w-3.5" /> sample commit
              <span className="ml-auto font-mono text-emerald-400">a3f9c21</span>
            </div>
            <p className="text-sm text-zinc-200">feat: add FAISS retriever for notes</p>
            <p className="mt-2 font-mono text-xs"><span className="text-emerald-400">+128</span> <span className="text-rose-400">−14</span></p>
          </div>
        </Float>
      </Slot>
      <Slot className="right-[5%] top-[330px]" delay={0.85}>
        <Float duration={7.5} delay={1.2}>
          <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-3 backdrop-blur-xl">
            <ScoreRing value={87} size={92} stroke={8} caption="sample" />
          </div>
        </Float>
      </Slot>

      <div className="mx-auto max-w-3xl text-center">
        <motion.div
          initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-zinc-400"
        >
          <Terminal className="h-3.5 w-3.5 text-emerald-400" /> GitViva · commit forensics + viva coach
        </motion.div>
        <motion.h1
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}
          className="bg-gradient-to-b from-white to-zinc-400 bg-clip-text text-4xl font-semibold tracking-tight text-transparent sm:text-6xl"
        >
          Prove the work.<br />Defend the code.
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.16 }}
          className="mx-auto mt-5 max-w-xl text-base text-zinc-400 sm:text-lg"
        >
          Paste a public GitHub repo. GitViva audits your commit history, scores real engineering effort, writes your
          README and resume bullets, then grills you on your own diffs.
        </motion.p>

        <motion.form
          onSubmit={submit}
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.24 }}
          className="mx-auto mt-9 flex w-full max-w-2xl flex-col gap-2 rounded-2xl border border-white/10 bg-zinc-900/60 p-2 shadow-[0_0_60px_-15px_rgba(16,185,129,0.35)] backdrop-blur-xl focus-within:border-emerald-400/40 sm:flex-row sm:items-center"
        >
          <label htmlFor="repo-url" className="sr-only">GitHub repository URL</label>
          <div className="flex flex-1 items-center gap-2 px-3">
            <Github className="h-5 w-5 shrink-0 text-zinc-500" />
            <input
              id="repo-url" type="text" inputMode="url" autoComplete="off" spellCheck={false} disabled={loading}
              value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/owner/repo"
              className="w-full bg-transparent py-3 text-sm text-white placeholder-zinc-600 outline-none disabled:opacity-60"
            />
          </div>
          <button
            type="submit" disabled={loading || !url.trim()}
            className="group flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? <><Loader2 className="h-4 w-4 animate-spin" /> Analyzing</> : <>Analyze <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></>}
          </button>
        </motion.form>

        {error && (
          <motion.p
            role="alert" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
            className="mx-auto mt-4 max-w-2xl rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-left text-sm text-rose-200"
          >
            {error}
          </motion.p>
        )}

        <div className="mt-5 flex flex-wrap justify-center gap-2 text-xs text-zinc-500">
          <span>Try:</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex} type="button" disabled={loading} onClick={() => setUrl(ex)}
              className="rounded-full border border-white/10 px-2.5 py-1 font-mono transition hover:border-emerald-400/40 hover:text-zinc-200 disabled:opacity-50"
            >
              {ex.replace("https://github.com/", "")}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
