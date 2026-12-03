"use client";

import { motion } from "framer-motion";
import { Download, FileText, GitBranch, ListChecks, Network, Sparkles } from "lucide-react";
import { fadeUp, stagger } from "@/lib/motion";
import type { AnalysisResult } from "@/lib/types";
import CopyButton from "./CopyButton";
import GlassCard from "./GlassCard";
import MermaidDiagram from "./MermaidDiagram";

function downloadReadme(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "README.md";
  a.click();
  URL.revokeObjectURL(url);
}

export default function PortfolioPanel({ data }: { data: AnalysisResult }) {
  const ai = data.ai;
  const fenced = "```mermaid\n" + data.mermaid + "\n```";

  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-4">
      <GlassCard className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-medium text-white"><Network className="h-4 w-4 text-zinc-500" /> Architecture diagram</p>
          <CopyButton text={fenced} label="Copy Mermaid" />
        </div>
        <MermaidDiagram code={data.mermaid} />
        <p className="mt-3 text-xs text-zinc-500">
          Built from the AST of {data.ast.files_parsed} of {data.ast.python_files_total} Python files. Highlighted nodes changed most recently. Arrows show local imports.
        </p>
      </GlassCard>

      {!ai ? (
        <GlassCard className="p-6">
          <p className="flex items-center gap-2 text-sm font-medium text-amber-300"><Sparkles className="h-4 w-4" /> AI-generated content unavailable</p>
          <p className="mt-2 text-sm text-zinc-400">{data.ai_error ?? "The AI step did not return a result."} Use the re-analyze button in the header to try again.</p>
        </GlassCard>
      ) : (
        <>
          <GlassCard className="p-5">
            <p className="mb-1 flex items-center gap-2 text-sm font-medium text-white"><ListChecks className="h-4 w-4 text-zinc-500" /> Resume bullets</p>
            <p className="mb-4 text-xs text-zinc-500">Generated strictly from verified repository metrics. Check each number before you use it.</p>
            <ul className="space-y-3">
              {ai.resume_bullets.map((b, i) => (
                <motion.li key={i} variants={fadeUp} className="flex items-start gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-3">
                  <span className="mt-0.5 font-mono text-xs text-emerald-400">0{i + 1}</span>
                  <p className="flex-1 text-sm leading-relaxed text-zinc-200">{b}</p>
                  <CopyButton text={b} label="" />
                </motion.li>
              ))}
            </ul>
            <div className="mt-3 flex justify-end"><CopyButton text={ai.resume_bullets.map((b) => `• ${b}`).join("\n")} label="Copy all" /></div>
          </GlassCard>

          <GlassCard className="p-5">
            <p className="mb-4 flex items-center gap-2 text-sm font-medium text-white"><GitBranch className="h-4 w-4 text-zinc-500" /> Engineering changelog</p>
            <ol className="relative space-y-4 border-l border-white/10 pl-5">
              {ai.changelog.map((item, i) => (
                <li key={i} className="relative">
                  <span className="absolute -left-[25px] top-1.5 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
                  <p className="text-sm font-medium text-zinc-100">{item.title}</p>
                  <p className="mt-0.5 text-sm text-zinc-400">{item.summary}</p>
                  {item.commits.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {item.commits.map((c) => (
                        <a key={c} href={`${data.repo.url}/commit/${c}`} target="_blank" rel="noreferrer" className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-emerald-400 hover:underline">{c}</a>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </GlassCard>

          <GlassCard glow={false} className="p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm font-medium text-white"><FileText className="h-4 w-4 text-zinc-500" /> README.md</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => downloadReadme(ai.readme_markdown)} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:border-emerald-400/40 hover:text-white">
                  <Download className="h-3.5 w-3.5" /> Download
                </button>
                <CopyButton text={ai.readme_markdown} label="Copy README" />
              </div>
            </div>
            <p className="mb-3 text-xs text-zinc-500">{ai.tagline}</p>
            <pre className="max-h-[460px] overflow-auto whitespace-pre-wrap rounded-xl bg-black/40 p-4 font-mono text-xs leading-relaxed text-zinc-300">{ai.readme_markdown}</pre>
          </GlassCard>
        </>
      )}
    </motion.div>
  );
}
