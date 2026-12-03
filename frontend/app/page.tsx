"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, FileText, GitCommitHorizontal, GraduationCap, RefreshCw, Star } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { AnalysisTerminal, DashboardSkeleton } from "@/components/AnalysisTerminal";
import FloatingHero from "@/components/FloatingHero";
import ForensicsPanel from "@/components/ForensicsPanel";
import PortfolioPanel from "@/components/PortfolioPanel";
import ScoreRing from "@/components/ScoreRing";
import Tabs, { type TabItem } from "@/components/Tabs";
import VivaPanel from "@/components/VivaPanel";
import { analyzeRepo } from "@/lib/api";
import type { AnalysisResult } from "@/lib/types";
import { useViva } from "@/lib/useViva";

type Status = "idle" | "loading" | "done" | "error";
type TabId = "forensics" | "portfolio" | "viva";

export default function Page() {
  const [status, setStatus] = useState<Status>("idle");
  const [data, setData] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("forensics");
  const [target, setTarget] = useState("");
  const controller = useRef<AbortController | null>(null);
  const viva = useViva(data);

  const analyze = useCallback(async (url: string, force = false) => {
    controller.current?.abort();
    const ctrl = new AbortController();
    controller.current = ctrl;
    setStatus("loading");
    setError(null);
    setTarget(url.replace(/^https?:\/\/(www\.)?github\.com\//, ""));
    try {
      const result = await analyzeRepo(url, force, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setData(result);
      setTab("forensics");
      setStatus("done");
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setStatus("error");
    }
  }, []);

  const reset = () => {
    controller.current?.abort();
    setData(null);
    setStatus("idle");
    setError(null);
  };

  const tabs: TabItem<TabId>[] = [
    { id: "forensics", label: "Commit Forensics", icon: <GitCommitHorizontal className="h-4 w-4" /> },
    { id: "portfolio", label: "README & Resume", icon: <FileText className="h-4 w-4" /> },
    { id: "viva", label: "Live Viva", icon: <GraduationCap className="h-4 w-4" />, badge: viva.questions.length ? `${viva.gradedCount}/${viva.questions.length}` : undefined },
  ];

  const showDashboard = status === "done" && data !== null;

  return (
    <main className="min-h-screen">
      <AnimatePresence mode="wait">
        {!showDashboard ? (
          <motion.div key="landing" exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.25 }}>
            <FloatingHero onAnalyze={(u) => void analyze(u)} loading={status === "loading"} error={status === "error" ? error : null} />
            <div className="px-6 pb-24">
              <AnimatePresence>{status === "loading" && <AnalysisTerminal key="terminal" target={target} />}</AnimatePresence>
              {status === "loading" && <DashboardSkeleton />}
            </div>
          </motion.div>
        ) : (
          <motion.div key="dashboard" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }}>
            <header className="sticky top-0 z-30 border-b border-white/10 bg-obsidian/80 backdrop-blur-xl">
              <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3 sm:px-6">
                <button type="button" onClick={reset} aria-label="New analysis" className="rounded-lg border border-white/10 p-2 text-zinc-400 transition hover:text-white"><ArrowLeft className="h-4 w-4" /></button>
                <ScoreRing value={data.score.total} size={44} stroke={5} delay={0.3} />
                <div className="min-w-0 flex-1">
                  <a href={data.repo.url} target="_blank" rel="noreferrer" className="block truncate text-sm font-semibold text-white hover:underline">{data.repo.full_name}</a>
                  <p className="flex items-center gap-3 truncate text-xs text-zinc-500">
                    <span className="truncate">{data.score.label}</span>
                    <span className="hidden items-center gap-1 sm:inline-flex"><Star className="h-3 w-3" />{data.repo.stars.toLocaleString()}</span>
                    {data.cached && <span className="hidden text-zinc-600 sm:inline">cached</span>}
                  </p>
                </div>
                <button type="button" onClick={() => void analyze(data.repo.url, true)} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-300 transition hover:border-emerald-400/40 hover:text-white">
                  <RefreshCw className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Re-analyze</span>
                </button>
              </div>
            </header>

            <div className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6">
              {data.repo.description && <p className="mb-5 text-sm text-zinc-400">{data.repo.description}</p>}
              <Tabs items={tabs} active={tab} onChange={setTab} />
              <div className="pt-6">
                <AnimatePresence mode="wait">
                  <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
                    {tab === "forensics" && <ForensicsPanel data={data} />}
                    {tab === "portfolio" && <PortfolioPanel data={data} />}
                    {tab === "viva" && <VivaPanel data={data} viva={viva} />}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
