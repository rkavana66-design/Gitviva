"use client";

import { motion } from "framer-motion";
import { Mic, Sparkles } from "lucide-react";
import type { VivaSession } from "@/lib/useViva";
import type { AnalysisResult } from "@/lib/types";
import GlassCard from "./GlassCard";
import ScoreRing from "./ScoreRing";
import VivaCard from "./VivaCard";

function readiness(avg: number): string {
  if (avg >= 8) return "Interview-ready: you can defend this code.";
  if (avg >= 6) return "Solid, but tighten the weaker answers before the real viva.";
  if (avg >= 4) return "Partial understanding. Re-read the diffs behind your low scores.";
  return "You need to revisit this code before anyone asks about it.";
}

export default function VivaPanel({ data, viva }: { data: AnalysisResult; viva: VivaSession }) {
  if (!data.ai || viva.questions.length === 0) {
    return (
      <GlassCard className="p-6">
        <p className="flex items-center gap-2 text-sm font-medium text-amber-300"><Sparkles className="h-4 w-4" /> Viva unavailable</p>
        <p className="mt-2 text-sm text-zinc-400">{data.ai_error ?? "No viva questions were generated."} Use the re-analyze button in the header to try again.</p>
      </GlassCard>
    );
  }
  const total = viva.questions.length;
  const byId = new Map(data.commits.map((c) => [c.sha, c]));

  return (
    <div className="space-y-4">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center gap-5 rounded-2xl border border-white/10 bg-zinc-900/60 p-4 backdrop-blur-xl">
        {viva.averageScore !== null ? (
          <ScoreRing value={viva.averageScore} max={10} size={72} stroke={7} caption="avg" />
        ) : (
          <span className="flex h-[72px] w-[72px] items-center justify-center rounded-full border border-dashed border-white/15 text-zinc-600"><Mic className="h-6 w-6" /></span>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-white">Live viva · {viva.gradedCount}/{total} answered</p>
          <p className="mt-0.5 text-sm text-zinc-400">
            {viva.averageScore !== null && viva.gradedCount === total ? readiness(viva.averageScore) : "Every question cites a real commit. Answer from memory, then get graded against the actual diff."}
          </p>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/5">
            <motion.div className="h-full origin-left bg-gradient-to-r from-emerald-400 to-cyan-400" animate={{ scaleX: viva.gradedCount / total }} transition={{ duration: 0.5, ease: "easeOut" }} />
          </div>
        </div>
      </motion.div>

      <div className="space-y-3">
        {viva.questions.map((q, i) => (
          <VivaCard
            key={q.id}
            index={i}
            question={q}
            commitMessage={byId.get(q.commit_sha)?.message ?? null}
            commitUrl={`${data.repo.url}/commit/${q.commit_sha}`}
            answer={viva.answers[q.id] ?? ""}
            onAnswerChange={(v) => viva.setAnswer(q.id, v)}
            onSubmit={() => void viva.submit(q)}
            grading={viva.grading === q.id}
            disabled={viva.grading !== null && viva.grading !== q.id}
            result={viva.results[q.id] ?? null}
            error={viva.errors[q.id] ?? null}
            open={viva.openId === q.id}
            onToggle={() => viva.toggle(q.id)}
          />
        ))}
      </div>
    </div>
  );
}
