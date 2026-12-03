"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, ChevronDown, FileCode2, GitCommitHorizontal, Lightbulb, Loader2, Send } from "lucide-react";
import type { KeyboardEvent } from "react";
import type { GradeResult, VivaQuestion } from "@/lib/types";
import ScoreRing from "./ScoreRing";

export interface VivaCardProps {
  index: number;
  question: VivaQuestion;
  commitMessage: string | null;
  commitUrl: string;
  answer: string;
  onAnswerChange: (value: string) => void;
  onSubmit: () => void;
  grading: boolean;
  disabled: boolean;
  result: GradeResult | null;
  error: string | null;
  open: boolean;
  onToggle: () => void;
}

const DIFFICULTY = {
  easy: "bg-emerald-500/15 text-emerald-300",
  medium: "bg-amber-500/15 text-amber-300",
  hard: "bg-rose-500/15 text-rose-300",
} as const;

const MIN_CHARS = 15;

export default function VivaCard(props: VivaCardProps) {
  const { index, question, commitMessage, commitUrl, answer, onAnswerChange, onSubmit, grading, disabled, result, error, open, onToggle } = props;
  const canSubmit = answer.trim().length >= MIN_CHARS && !grading && !disabled;

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canSubmit) onSubmit();
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ layout: { duration: 0.3, ease: "easeOut" }, delay: index * 0.06 }}
      className={`overflow-hidden rounded-2xl border bg-zinc-900/60 backdrop-blur-xl transition-colors ${open ? "border-emerald-400/30" : "border-white/10 hover:border-white/20"}`}
    >
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 p-4 text-left">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/5 font-mono text-sm text-zinc-300">
          {result ? <span className={result.score >= 7 ? "text-emerald-300" : result.score >= 4 ? "text-amber-300" : "text-rose-300"}>{result.score}</span> : index + 1}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1 font-mono text-emerald-400"><GitCommitHorizontal className="h-3.5 w-3.5" />{question.commit_sha.slice(0, 7)}</span>
            {question.file && <span className="inline-flex max-w-[220px] items-center gap-1 truncate font-mono"><FileCode2 className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{question.file}</span></span>}
            <span className={`rounded-md px-1.5 py-0.5 text-[10px] uppercase tracking-wide ${DIFFICULTY[question.difficulty]}`}>{question.difficulty}</span>
          </span>
          {!open && <span className="mt-1 block truncate text-sm text-zinc-300">{question.question}</span>}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div key="body" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="space-y-4 px-4 pb-4">
            <p className="text-base leading-relaxed text-white">{question.question}</p>
            {commitMessage && (
              <a href={commitUrl} target="_blank" rel="noreferrer" className="block truncate rounded-lg bg-black/30 px-3 py-2 font-mono text-xs text-zinc-400 hover:text-zinc-200">
                {question.commit_sha.slice(0, 7)} · {commitMessage}
              </a>
            )}
            <div>
              <label htmlFor={`answer-${question.id}`} className="sr-only">Your answer</label>
              <textarea
                id={`answer-${question.id}`} value={answer} onChange={(e) => onAnswerChange(e.target.value)} onKeyDown={onKey}
                rows={5} maxLength={4000} disabled={grading} placeholder="Explain your reasoning, the trade-offs, and what you would change…"
                className="w-full resize-y rounded-xl border border-white/10 bg-black/30 p-3 text-sm text-zinc-100 placeholder-zinc-600 outline-none transition focus:border-emerald-400/40 disabled:opacity-60"
              />
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="text-xs text-zinc-600">{answer.length}/4000 · Ctrl/⌘ + Enter to submit</span>
                <button
                  type="button" onClick={onSubmit} disabled={!canSubmit}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {grading ? <><Loader2 className="h-4 w-4 animate-spin" /> Grading</> : <><Send className="h-4 w-4" /> {result ? "Re-grade" : "Submit answer"}</>}
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>
            )}

            <AnimatePresence>
              {result && (
                <motion.div
                  key={`${result.score}-${result.verdict}`}
                  initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.4, ease: "easeOut" }}
                  className="rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.04] to-transparent p-4"
                >
                  <div className="flex items-center gap-4">
                    <ScoreRing value={result.score} max={10} size={84} stroke={8} caption="/ 10" />
                    <div>
                      <p className="text-xs uppercase tracking-widest text-zinc-500">Examiner verdict</p>
                      <p className="mt-1 text-base font-medium text-white">{result.verdict}</p>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    {result.strengths.length > 0 && (
                      <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/5 p-3">
                        <p className="mb-1.5 text-xs font-medium text-emerald-300">What you got right</p>
                        <ul className="space-y-1 text-sm text-zinc-300">{result.strengths.map((s, i) => <li key={i}>• {s}</li>)}</ul>
                      </div>
                    )}
                    {result.gaps.length > 0 && (
                      <div className="rounded-xl border border-amber-400/20 bg-amber-500/5 p-3">
                        <p className="mb-1.5 text-xs font-medium text-amber-300">Gaps to close</p>
                        <ul className="space-y-1 text-sm text-zinc-300">{result.gaps.map((g, i) => <li key={i}>• {g}</li>)}</ul>
                      </div>
                    )}
                  </div>
                  <div className="mt-3 rounded-xl border border-white/10 bg-black/30 p-3">
                    <p className="mb-1.5 font-mono text-xs text-cyan-300">code-level critique</p>
                    <p className="text-sm leading-relaxed text-zinc-300">{result.code_critique}</p>
                  </div>
                  {result.model_answer_hint && (
                    <details className="group mt-3">
                      <summary className="flex cursor-pointer list-none items-center gap-2 text-xs text-zinc-400 hover:text-zinc-200"><Lightbulb className="h-3.5 w-3.5" /> What a strong answer covers</summary>
                      <p className="mt-2 text-sm text-zinc-400">{result.model_answer_hint}</p>
                    </details>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
