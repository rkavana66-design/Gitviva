"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { gradeViva } from "./api";
import type { AnalysisResult, GradeResult, VivaQuestion } from "./types";

export interface VivaSession {
  questions: VivaQuestion[];
  answers: Record<number, string>;
  results: Record<number, GradeResult>;
  errors: Record<number, string>;
  grading: number | null;
  openId: number | null;
  gradedCount: number;
  averageScore: number | null;
  setAnswer: (id: number, value: string) => void;
  toggle: (id: number) => void;
  submit: (question: VivaQuestion) => Promise<void>;
}

export function useViva(analysis: AnalysisResult | null): VivaSession {
  const questions = useMemo(() => analysis?.ai?.viva_questions ?? [], [analysis]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [results, setResults] = useState<Record<number, GradeResult>>({});
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [grading, setGrading] = useState<number | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);

  useEffect(() => {
    setAnswers({});
    setResults({});
    setErrors({});
    setGrading(null);
    setOpenId(questions[0]?.id ?? null);
  }, [questions]);

  const setAnswer = useCallback((id: number, value: string) => setAnswers((a) => ({ ...a, [id]: value })), []);
  const toggle = useCallback((id: number) => setOpenId((cur) => (cur === id ? null : id)), []);

  const submit = useCallback(
    async (q: VivaQuestion) => {
      if (!analysis) return;
      setGrading(q.id);
      setErrors((e) => {
        const next = { ...e };
        delete next[q.id];
        return next;
      });
      try {
        const result = await gradeViva({
          repo_url: analysis.repo.url,
          commit_sha: q.commit_sha,
          file: q.file,
          question: q.question,
          expected_points: q.expected_points,
          answer: answers[q.id] ?? "",
        });
        setResults((r) => ({ ...r, [q.id]: result }));
      } catch (err) {
        setErrors((e) => ({ ...e, [q.id]: err instanceof Error ? err.message : "Grading failed. Please try again." }));
      } finally {
        setGrading(null);
      }
    },
    [analysis, answers],
  );

  const scores = Object.values(results).map((r) => r.score);
  return {
    questions, answers, results, errors, grading, openId,
    gradedCount: scores.length,
    averageScore: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
    setAnswer, toggle, submit,
  };
}
