"""GitViva API: /analyze-repo and /grade-viva."""
from __future__ import annotations

import logging
import os
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any, AsyncIterator

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

load_dotenv()

from analyzer import (  # noqa: E402
    AnalysisResult, GitHubClient, GitHubError, analyze_repository, fetch_commit_for_grading, parse_repo_url,
)
from llm import (  # noqa: E402
    AIBundle, GradeResult, LLMError, ANALYZE_SYSTEM, GRADE_SYSTEM, build_analyze_prompt, build_grade_prompt,
    generate, ground_bundle, provider,
)

logger = logging.getLogger("gitviva")
logging.basicConfig(level=logging.INFO)


class TTLCache:
    def __init__(self, ttl: int, maxsize: int = 32) -> None:
        self.ttl, self.maxsize = ttl, maxsize
        self._data: dict[str, tuple[float, Any]] = {}

    def get(self, key: str) -> Any | None:
        item = self._data.get(key)
        if item is None:
            return None
        if time.time() - item[0] > self.ttl:
            del self._data[key]
            return None
        return item[1]

    def set(self, key: str, value: Any) -> None:
        if len(self._data) >= self.maxsize:
            del self._data[min(self._data, key=lambda k: self._data[k][0])]
        self._data[key] = (time.time(), value)


_TTL = int(os.getenv("CACHE_TTL_SECONDS", "900"))
analysis_cache = TTLCache(_TTL)
ai_cache = TTLCache(_TTL)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.http = httpx.AsyncClient(
        timeout=httpx.Timeout(30.0, connect=10.0), follow_redirects=True,
        limits=httpx.Limits(max_connections=40, max_keepalive_connections=10),
    )
    yield
    await app.state.http.aclose()


app = FastAPI(title="GitViva API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",") if o.strip()],
    allow_origin_regex=os.getenv("ALLOWED_ORIGIN_REGEX") or None,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
    allow_credentials=False,
)


@app.exception_handler(GitHubError)
async def github_error_handler(_: Request, exc: GitHubError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message, "code": exc.code})


@app.exception_handler(LLMError)
async def llm_error_handler(_: Request, exc: LLMError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message, "code": "llm_error"})


class AnalyzeRequest(BaseModel):
    repo_url: str = Field(min_length=3, max_length=300)
    force_refresh: bool = False


class GradeRequest(BaseModel):
    repo_url: str = Field(min_length=3, max_length=300)
    commit_sha: str = Field(pattern=r"^[0-9a-fA-F]{7,40}$")
    file: str = Field(default="", max_length=300)
    question: str = Field(min_length=5, max_length=1500)
    expected_points: list[str] = Field(default_factory=list, max_length=6)
    answer: str = Field(max_length=4000)


@app.get("/")
@app.get("/health")
async def health() -> dict[str, Any]:
    return {"service": "gitviva", "status": "ok", "llm_provider": provider(), "github_token": bool(os.getenv("GITHUB_TOKEN"))}


def _gh(request: Request) -> GitHubClient:
    return GitHubClient(request.app.state.http, os.getenv("GITHUB_TOKEN") or None)


@app.post("/analyze-repo")
async def analyze_repo(req: AnalyzeRequest, request: Request) -> dict[str, Any]:
    owner, repo = parse_repo_url(req.repo_url)
    key = f"{owner}/{repo}".lower()
    cached = False
    result: AnalysisResult | None = None if req.force_refresh else analysis_cache.get(key)
    try:
        if result is None:
            result = await analyze_repository(_gh(request), owner, repo)
            analysis_cache.set(key, result)
        else:
            cached = True
        ai: dict[str, Any] | None = None if req.force_refresh else ai_cache.get(key)
        ai_error: str | None = None
        if ai is None:
            if provider() is None:
                ai_error = "No LLM key configured on the server, so README, resume and viva features are unavailable."
            else:
                try:
                    bundle = await generate(
                        request.app.state.http, AIBundle, ANALYZE_SYSTEM, build_analyze_prompt(result.ai_context), max_tokens=3600
                    )
                    ai = ground_bundle(bundle, result.ai_context["commit_index"], result.ai_context["top_shas"]).model_dump()
                    ai_cache.set(key, ai)
                except LLMError as exc:
                    ai_error = exc.message
    except (GitHubError, LLMError):
        raise
    except Exception as exc:  # noqa: BLE001
        logger.exception("analyze-repo failed")
        raise HTTPException(status_code=500, detail="Unexpected server error while analyzing the repository.") from exc
    return {**result.public, "ai": ai, "ai_error": ai_error, "cached": cached, "generated_at": datetime.now(timezone.utc).isoformat()}


@app.post("/grade-viva")
async def grade_viva(req: GradeRequest, request: Request) -> dict[str, Any]:
    answer = req.answer.strip()
    if len(answer) < 15:
        return GradeResult(
            score=0, verdict="Answer too short to evaluate.", gaps=["Explain your reasoning in at least a couple of sentences."],
            code_critique="No technical content was provided, so nothing could be checked against the commit diff.",
            model_answer_hint="Describe what the code does, why you chose that approach, and what the alternatives were.",
        ).model_dump()
    if provider() is None:
        raise LLMError("No LLM key configured on the server.", 503)
    owner, repo = parse_repo_url(req.repo_url)
    try:
        commit = await fetch_commit_for_grading(_gh(request), owner, repo, req.commit_sha, req.file)
        graded = await generate(
            request.app.state.http, GradeResult, GRADE_SYSTEM,
            build_grade_prompt(req.question, req.expected_points, commit, answer), max_tokens=900,
        )
    except (GitHubError, LLMError):
        raise
    except Exception as exc:  # noqa: BLE001
        logger.exception("grade-viva failed")
        raise HTTPException(status_code=500, detail="Unexpected server error while grading.") from exc
    return graded.model_dump()
