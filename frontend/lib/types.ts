export type Severity = "critical" | "warning" | "info" | "good";

export interface RepoMeta {
  owner: string; name: string; full_name: string; url: string; description: string | null;
  default_branch: string; language: string | null; stars: number; forks: number;
  is_fork: boolean; topics: string[]; pushed_at: string | null;
}
export interface WindowInfo {
  analyzed: number; total_commits: number | null; history_complete: boolean;
  first_commit_at: string; last_commit_at: string; span_hours: number; active_days: number;
}
export interface ScoreComponent { key: string; label: string; score: number; max: number; detail: string }
export interface ScoreInfo { total: number; label: string; summary: string; components: ScoreComponent[] }
export interface Flag { severity: Severity; title: string; detail: string }
export interface SecretFinding { kind: string; file: string; ref: string; preview: string }
export interface Hygiene {
  readme: boolean; dependency_manifest: boolean; dependency_file: string | null; gitignore: boolean;
  tests: boolean; test_files: number; env_committed: boolean; secrets: SecretFinding[];
}
export interface TouchedSymbol { file: string; name: string; kind: "added" | "modified" }
export interface CommitSummary {
  sha: string; short: string; message: string; author: string; date: string; additions: number;
  deletions: number; code_additions: number; files_changed: number; touched: TouchedSymbol[]; tags: string[];
}
export interface DailyPoint { day: string; commits: number; additions: number; deletions: number }
export interface Contributor { name: string; commits: number; additions: number; deletions: number; share: number }
export interface LanguageStat { name: string; files: number }
export interface AstModule { path: string; loc: number; functions: number; classes: string[]; function_names: string[] }
export interface AstSummary {
  files_parsed: number; python_files_total: number; functions: number; classes: number;
  documented_ratio: number; avg_complexity: number;
  top_functions: { file: string; name: string; lineno: number; complexity: number; loc: number }[];
  modules: AstModule[]; external_packages: { name: string; files: number }[]; edges: string[][];
}
export interface VivaQuestion {
  id: number; commit_sha: string; file: string; difficulty: "easy" | "medium" | "hard";
  question: string; expected_points: string[];
}
export interface ChangelogItem { title: string; commits: string[]; summary: string }
export interface AIBundle {
  tagline: string; changelog: ChangelogItem[]; readme_markdown: string;
  resume_bullets: string[]; viva_questions: VivaQuestion[];
}
export interface AnalysisResult {
  repo: RepoMeta; window: WindowInfo; score: ScoreInfo; flags: Flag[]; hygiene: Hygiene;
  commits: CommitSummary[]; daily: DailyPoint[]; contributors: Contributor[]; languages: LanguageStat[];
  ast: AstSummary; mermaid: string; warnings: string[];
  rate_limit: { remaining: number | null; limit: number | null; authenticated: boolean };
  ai: AIBundle | null; ai_error: string | null; cached: boolean; generated_at: string;
}
export interface GradeRequest {
  repo_url: string; commit_sha: string; file: string; question: string; expected_points: string[]; answer: string;
}
export interface GradeResult {
  score: number; verdict: string; strengths: string[]; gaps: string[]; code_critique: string; model_answer_hint: string;
}
