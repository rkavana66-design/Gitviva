import type { AnalysisResult, GradeRequest, GradeResult } from "./types";

const BASE = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/+$/, "");

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function extractDetail(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null || !("detail" in payload)) return null;
  const detail = (payload as { detail: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as { msg?: unknown };
    if (typeof first?.msg === "string") return `Invalid request: ${first.msg}`;
  }
  return null;
}

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(`Cannot reach the GitViva API at ${BASE}. Check that the backend is running and NEXT_PUBLIC_API_URL is correct.`, 0);
  }
  const text = await res.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  if (!res.ok) throw new ApiError(extractDetail(payload) ?? `Request failed (HTTP ${res.status}).`, res.status);
  return payload as T;
}

export const analyzeRepo = (repoUrl: string, forceRefresh: boolean, signal?: AbortSignal) =>
  post<AnalysisResult>("/analyze-repo", { repo_url: repoUrl, force_refresh: forceRefresh }, signal);

export const gradeViva = (req: GradeRequest, signal?: AbortSignal) => post<GradeResult>("/grade-viva", req, signal);
