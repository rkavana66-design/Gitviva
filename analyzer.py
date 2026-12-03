"""GitViva analyzer: GitHub REST ingestion, AST extraction and authenticity heuristics."""
from __future__ import annotations

import ast
import asyncio
import math
import os
import re
import sys
import time
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote

import httpx

GITHUB_API = "https://api.github.com"
COMMIT_WINDOW = int(os.getenv("COMMIT_WINDOW", "25"))
MAX_AST_FILES = int(os.getenv("MAX_AST_FILES", "12"))
MAX_FILE_BYTES = 80_000
DETAIL_CONCURRENCY = 6
PATCH_EXCERPT_CHARS = 900
GRADE_PATCH_CHARS = 3500

_STDLIB: frozenset[str] = frozenset(getattr(sys, "stdlib_module_names", ())) | {"__future__"}

_NOISE_RE = re.compile(
    r"(^|/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|Pipfile\.lock|Cargo\.lock|composer\.lock|go\.sum)$"
    r"|\.min\.(js|css)$"
    r"|\.(map|svg|png|jpe?g|gif|ico|pdf|woff2?|ttf|zip|pkl|h5|pt|bin|ipynb)$"
    r"|(^|/)(node_modules|vendor|dist|build|__pycache__)/",
    re.I,
)
_GENERIC_MSG = re.compile(
    r"^(?:initial commit|first commit|init|updates?|updated|add(?:ed)? files?(?: via upload)?|upload(?:ed)? files?|"
    r"commit|changes?|fix(?:es)?|final|done|tests?|testing|wip|misc|stuff|code|\.+|[a-z])$"
    r"|^(?:update|create|delete|rename|upload) [\w./-]+$",
    re.I,
)
_HUNK_RE = re.compile(r"^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@\s?(.*)$")
_DEF_RE = re.compile(r"\b(?:def|class|function|func|fn)\s+([A-Za-z_]\w*)")
_ADDED_DEF_RE = re.compile(r"^\+\s*(?:async\s+)?(?:def|class)\s+([A-Za-z_]\w*)")

_PLACEHOLDER_WORDS = ("your", "xxx", "example", "changeme", "placeholder", "dummy", "sample", "<", "${", "{{", "environ", "getenv", "process.env")
_SECRET_PATTERNS: list[tuple[str, re.Pattern[str], int]] = [
    ("AWS access key", re.compile(r"\bAKIA[0-9A-Z]{16}\b"), 0),
    ("GitHub token", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{36,}\b"), 0),
    ("Groq API key", re.compile(r"\bgsk_[A-Za-z0-9]{20,}\b"), 0),
    ("OpenAI-style key", re.compile(r"\bsk-[A-Za-z0-9_\-]{20,}\b"), 0),
    ("Google API key", re.compile(r"\bAIza[0-9A-Za-z_\-]{35}\b"), 0),
    ("Slack token", re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}\b"), 0),
    ("Private key block", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----"), 0),
    (
        "Hardcoded credential",
        re.compile(r"(?i)\b(api[_-]?key|secret|passwd|password|token|auth[_-]?key)\w*\s*[:=]\s*[\"']([A-Za-z0-9_\-/+=.]{12,})[\"']"),
        2,
    ),
]

_LANG_BY_EXT = {
    ".py": "Python", ".js": "JavaScript", ".jsx": "JavaScript", ".ts": "TypeScript", ".tsx": "TypeScript",
    ".java": "Java", ".cpp": "C++", ".cc": "C++", ".c": "C", ".h": "C/C++", ".go": "Go", ".rs": "Rust",
    ".ipynb": "Jupyter Notebook", ".html": "HTML", ".css": "CSS", ".rb": "Ruby", ".php": "PHP",
    ".kt": "Kotlin", ".swift": "Swift", ".cs": "C#", ".sql": "SQL", ".sh": "Shell",
}


class GitHubError(Exception):
    def __init__(self, status_code: int, message: str, code: str = "github_error") -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message
        self.code = code


def _int(value: str | None) -> int | None:
    try:
        return int(value) if value is not None else None
    except ValueError:
        return None


def parse_repo_url(url: str) -> tuple[str, str]:
    text = url.strip()
    match = re.match(
        r"^(?:https?://)?(?:www\.)?github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?(?:[/?#].*)?$", text
    )
    if not match and "://" not in text and not text.lower().startswith(("github.com", "www.github.com")):
        match = re.match(r"^([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)$", text)
    if not match:
        raise GitHubError(400, "Enter a public GitHub repository URL such as https://github.com/owner/repo.", "bad_url")
    owner, repo = match.group(1), match.group(2)
    if repo.endswith(".git"):
        repo = repo[:-4]
    return owner, repo


class GitHubClient:
    def __init__(self, http: httpx.AsyncClient, token: str | None = None) -> None:
        self.http = http
        self.authenticated = bool(token)
        self.headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "GitViva/1.0",
        }
        if token:
            self.headers["Authorization"] = f"Bearer {token}"
        self.rate_remaining: int | None = None
        self.rate_limit: int | None = None

    def _track(self, headers: httpx.Headers) -> None:
        remaining, limit = _int(headers.get("x-ratelimit-remaining")), _int(headers.get("x-ratelimit-limit"))
        if remaining is not None:
            self.rate_remaining = remaining
        if limit is not None:
            self.rate_limit = limit

    @staticmethod
    def _is_rate_limited(resp: httpx.Response) -> bool:
        return (
            resp.status_code == 429
            or resp.headers.get("x-ratelimit-remaining") == "0"
            or "rate limit" in resp.text.lower()
        )

    def _rate_message(self, resp: httpx.Response) -> str:
        reset = _int(resp.headers.get("x-ratelimit-reset"))
        wait = f" Resets in about {max(1, math.ceil((reset - time.time()) / 60))} min." if reset else ""
        tip = "" if self.authenticated else " Add a GITHUB_TOKEN to the backend .env to raise the limit from 60 to 5,000 requests/hour."
        return f"GitHub API rate limit reached.{wait}{tip}"

    async def request(self, path: str, params: dict[str, Any] | None = None, raw: bool = False) -> httpx.Response:
        headers = dict(self.headers)
        if raw:
            headers["Accept"] = "application/vnd.github.raw+json"
        for attempt in range(3):
            try:
                resp = await self.http.get(f"{GITHUB_API}{path}", params=params, headers=headers)
            except httpx.TimeoutException:
                if attempt == 2:
                    raise GitHubError(504, "GitHub took too long to respond. Try again in a moment.", "timeout")
                await asyncio.sleep(1 + attempt)
                continue
            except httpx.HTTPError as exc:
                raise GitHubError(502, f"Could not reach GitHub ({exc.__class__.__name__}).", "network") from exc
            self._track(resp.headers)
            status = resp.status_code
            if status == 200:
                return resp
            if status == 404:
                raise GitHubError(404, "Repository not found. Check the URL; private repositories are not supported.", "not_found")
            if status == 409:
                raise GitHubError(422, "This repository is empty, so there are no commits to analyze.", "empty_repo")
            if status in (403, 429):
                if self._is_rate_limited(resp):
                    retry_after = _int(resp.headers.get("retry-after"))
                    if retry_after is not None and retry_after <= 5 and attempt < 2:
                        await asyncio.sleep(retry_after + 0.5)
                        continue
                    raise GitHubError(429, self._rate_message(resp), "rate_limited")
                raise GitHubError(403, "GitHub denied access to this repository (it may be restricted or blocked).", "forbidden")
            if status >= 500 and attempt < 2:
                await asyncio.sleep(1 + attempt)
                continue
            raise GitHubError(502, f"GitHub returned an unexpected response (HTTP {status}).", "github_error")
        raise GitHubError(502, "GitHub request failed after retries.", "github_error")

    async def get_json(self, path: str, params: dict[str, Any] | None = None) -> Any:
        return (await self.request(path, params)).json()

    async def get_text(self, path: str, params: dict[str, Any] | None = None) -> str:
        return (await self.request(path, params, raw=True)).text

    async def count_commits(self, owner: str, repo: str) -> int | None:
        resp = await self.request(f"/repos/{owner}/{repo}/commits", params={"per_page": 1})
        last = re.search(r'[?&]page=(\d+)>;\s*rel="last"', resp.headers.get("link", ""))
        if last:
            return int(last.group(1))
        data = resp.json()
        return len(data) if isinstance(data, list) else None


@dataclass
class AnalysisResult:
    public: dict[str, Any]
    ai_context: dict[str, Any]


# --------------------------------------------------------------------------- helpers


def _parse_dt(value: str | None) -> datetime:
    if value:
        try:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
            return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        except ValueError:
            pass
    return datetime.now(timezone.utc)


def touched_symbols(filename: str, patch: str) -> list[dict[str, str]]:
    seen: dict[str, str] = {}
    for line in patch.splitlines():
        hunk = _HUNK_RE.match(line)
        if hunk:
            found = _DEF_RE.search(hunk.group(1))
            if found:
                seen.setdefault(found.group(1), "modified")
            continue
        added = _ADDED_DEF_RE.match(line)
        if added:
            seen[added.group(1)] = "added"
    return [{"file": filename, "name": n, "kind": k} for n, k in list(seen.items())[:8]]


def scan_text(text: str, file: str, ref: str) -> list[dict[str, str]]:
    findings: list[dict[str, str]] = []
    for kind, pattern, group in _SECRET_PATTERNS:
        for match in pattern.finditer(text):
            value = match.group(group)
            low = value.lower()
            if kind == "Hardcoded credential" and (
                any(w in low for w in _PLACEHOLDER_WORDS) or len(set(value)) < 5
            ):
                continue
            preview = value[:4] + "\u2022" * 6 if kind != "Private key block" else "-----BEGIN PRIVATE KEY-----"
            findings.append({"kind": kind, "file": file, "ref": ref, "preview": preview})
    return findings


def _normalize_commit(raw: dict[str, Any]) -> dict[str, Any]:
    commit = raw.get("commit") or {}
    author = commit.get("author") or {}
    gh_author = raw.get("author") or {}
    message = (commit.get("message") or "").strip()
    first_line = (message.splitlines()[0] if message else "(no message)")[:140]
    files: list[dict[str, Any]] = [
        {
            "filename": f.get("filename", ""),
            "status": f.get("status", "modified"),
            "additions": int(f.get("additions", 0)),
            "deletions": int(f.get("deletions", 0)),
            "patch": f.get("patch") or "",
        }
        for f in (raw.get("files") or [])
    ]
    stats = raw.get("stats") or {}
    additions = int(stats.get("additions", sum(f["additions"] for f in files)))
    deletions = int(stats.get("deletions", sum(f["deletions"] for f in files)))
    code_additions = (
        sum(f["additions"] for f in files if not _NOISE_RE.search(f["filename"])) if files else additions
    )
    touched: list[dict[str, str]] = []
    for f in files:
        if f["patch"] and not _NOISE_RE.search(f["filename"]):
            touched.extend(touched_symbols(f["filename"], f["patch"]))
    sha = raw.get("sha", "")
    return {
        "sha": sha,
        "short": sha[:7],
        "message": first_line,
        "author": author.get("name") or gh_author.get("login") or "unknown",
        "author_key": gh_author.get("login") or author.get("name") or "unknown",
        "dt": _parse_dt(author.get("date") or (commit.get("committer") or {}).get("date")),
        "additions": additions,
        "deletions": deletions,
        "code_additions": code_additions,
        "files": files,
        "touched": touched[:12],
    }


# --------------------------------------------------------------------------- AST


_BRANCH_NODES = (
    ast.If, ast.For, ast.AsyncFor, ast.While, ast.ExceptHandler, ast.With, ast.AsyncWith,
    ast.BoolOp, ast.IfExp, ast.comprehension, ast.Assert,
)


def _unparse(node: ast.AST) -> str:
    try:
        return ast.unparse(node)
    except Exception:  # noqa: BLE001 - defensive: unparse can fail on odd nodes
        return "?"


class _Collector(ast.NodeVisitor):
    def __init__(self) -> None:
        self.stack: list[str] = []
        self.functions: list[dict[str, Any]] = []
        self.classes: list[dict[str, Any]] = []
        self.imports: list[dict[str, Any]] = []

    def visit_ClassDef(self, node: ast.ClassDef) -> None:
        self.classes.append(
            {
                "name": node.name,
                "lineno": node.lineno,
                "bases": [_unparse(b) for b in node.bases][:4],
                "methods": [n.name for n in node.body if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))],
                "has_docstring": ast.get_docstring(node) is not None,
            }
        )
        self.stack.append(node.name)
        self.generic_visit(node)
        self.stack.pop()

    def _function(self, node: ast.FunctionDef | ast.AsyncFunctionDef) -> None:
        end = getattr(node, "end_lineno", None) or node.lineno
        self.functions.append(
            {
                "name": ".".join([*self.stack, node.name]),
                "lineno": node.lineno,
                "loc": end - node.lineno + 1,
                "args": len(node.args.args) + len(node.args.kwonlyargs),
                "is_async": isinstance(node, ast.AsyncFunctionDef),
                "has_docstring": ast.get_docstring(node) is not None,
                "complexity": 1 + sum(isinstance(n, _BRANCH_NODES) for n in ast.walk(node)),
            }
        )
        self.stack.append(node.name)
        self.generic_visit(node)
        self.stack.pop()

    def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
        self._function(node)

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef) -> None:
        self._function(node)

    def visit_Import(self, node: ast.Import) -> None:
        for alias in node.names:
            self.imports.append({"module": alias.name, "names": [], "level": 0})

    def visit_ImportFrom(self, node: ast.ImportFrom) -> None:
        self.imports.append({"module": node.module or "", "names": [a.name for a in node.names], "level": node.level})


def analyze_python_source(path: str, source: str) -> dict[str, Any] | None:
    try:
        tree = ast.parse(source, filename=path)
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        return None
    collector = _Collector()
    collector.visit(tree)
    return {
        "path": path,
        "loc": sum(1 for line in source.splitlines() if line.strip()),
        "functions": collector.functions,
        "classes": collector.classes,
        "imports": collector.imports,
        "has_main": "__main__" in source,
        "module_docstring": ast.get_docstring(tree) is not None,
    }


def _module_name(path: str) -> str:
    parts = path[:-3].split("/")
    if parts[-1] == "__init__":
        parts = parts[:-1]
    return ".".join(parts)


def _lookup(candidate: str, importer: str, index: dict[str, str]) -> str | None:
    if not candidate:
        return None
    hit = index.get(candidate)
    if hit and hit != importer:
        return hit
    for dotted, path in index.items():
        if path != importer and (dotted == candidate or dotted.endswith("." + candidate)):
            return path
    return None


def _resolve_local(imp: dict[str, Any], importer: str, index: dict[str, str]) -> set[str]:
    module: str = imp["module"]
    if imp["level"]:
        pkg = importer.split("/")[:-1]
        cut = imp["level"] - 1
        if cut > len(pkg):
            return set()
        base = ".".join([*pkg[: len(pkg) - cut], *([module] if module else [])])
    else:
        base = module
    hits = {h for n in imp["names"] if (h := _lookup(f"{base}.{n}" if base else n, importer, index))}
    if not hits and (h := _lookup(base, importer, index)):
        hits.add(h)
    return hits


def _py_candidate(path: str, size: int | None) -> bool:
    if not path.endswith(".py"):
        return False
    low = "/" + path.lower()
    skip = ("/venv/", "/.venv/", "/env/", "/site-packages/", "/node_modules/", "/build/", "/dist/",
            "/__pycache__/", "/migrations/", "/tests/", "/test/", "/docs/")
    if any(s in low for s in skip) or low.rsplit("/", 1)[-1].startswith("test_"):
        return False
    return size is None or size <= MAX_FILE_BYTES


def build_mermaid(modules: list[dict[str, Any]], edges: set[tuple[str, str]], hot: list[str], tree_paths: list[str]) -> str:
    def clean(text: str) -> str:
        return re.sub(r'["\[\]{}()<>|`]', "'", text)

    lines = ["flowchart LR"]
    if modules:
        degree: Counter[str] = Counter()
        for a, b in edges:
            degree[a] += 1
            degree[b] += 1
        ranked = sorted(modules, key=lambda m: -(degree[m["path"]] * 3 + len(m["functions"]) + 2 * len(m["classes"])))[:18]
        ids = {m["path"]: f"n{i}" for i, m in enumerate(ranked)}
        groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for m in ranked:
            folder = m["path"].rsplit("/", 1)[0] if "/" in m["path"] else ""
            groups[folder].append(m)

        def node(m: dict[str, Any]) -> str:
            label = f'{clean(m["path"].rsplit("/", 1)[-1])}<br/>{len(m["functions"])} fn \u00b7 {len(m["classes"])} cls'
            return f'{ids[m["path"]]}["{label}"]'

        for i, (folder, mods) in enumerate(sorted(groups.items())):
            if folder:
                lines.append(f'  subgraph g{i}["{clean(folder)}/"]')
                lines.extend(f"    {node(m)}" for m in mods)
                lines.append("  end")
            else:
                lines.extend(f"  {node(m)}" for m in mods)
        for a, b in sorted(edges):
            if a in ids and b in ids:
                lines.append(f"  {ids[a]} --> {ids[b]}")
        hot_ids = [ids[p] for p in hot if p in ids]
    else:
        tops: Counter[str] = Counter(p.split("/")[0] if "/" in p else "(root files)" for p in tree_paths)
        lines.append('  root(["repository"])')
        hot_ids = []
        for i, (name, count) in enumerate(tops.most_common(10)):
            lines.append(f'  d{i}["{clean(name)}<br/>{count} files"]')
            lines.append(f"  root --> d{i}")
    lines.append("  classDef default fill:#18181b,stroke:#3f3f46,color:#e4e4e7")
    if hot_ids:
        lines.append("  classDef hot fill:#052e2b,stroke:#34d399,color:#d1fae5")
        lines.append(f"  class {','.join(hot_ids)} hot")
    return "\n".join(lines)


# --------------------------------------------------------------------------- scoring


def _label(total: int) -> tuple[str, str]:
    if total >= 80:
        return "Strong iterative engineering", "History shows steady, incremental work with healthy project hygiene."
    if total >= 60:
        return "Mostly iterative", "Largely incremental history with a few weak signals worth explaining in a viva."
    if total >= 40:
        return "Mixed signals", "Some iterative work, but patterns suggest parts may have been added in bulk."
    return "Likely bulk upload", "History looks like a dump of finished code rather than incremental development."


def evaluate(commits: list[dict[str, Any]], hygiene: dict[str, Any], tree_ok: bool, meta: dict[str, Any],
             total_commits: int | None) -> tuple[dict[str, Any], list[dict[str, str]], dict[str, Any]]:
    n = len(commits)
    dates = [c["dt"] for c in commits]
    active_days = len({d.date() for d in dates})
    span_h = (dates[-1] - dates[0]).total_seconds() / 3600 if n > 1 else 0.0
    code_adds = [c["code_additions"] for c in commits]
    total_code = sum(code_adds)
    top_add = max(code_adds, default=0)
    share = top_add / total_code if total_code else 0.0
    gaps = [(dates[i] - dates[i - 1]).total_seconds() for i in range(1, n)]
    burst = sum(1 for g in gaps if g < 120) / len(gaps) if gaps else 0.0
    generic = sum(1 for c in commits if _GENERIC_MSG.match(c["message"].strip().rstrip(".!"))) / n
    avg_len = sum(len(c["message"]) for c in commits) / n
    secrets = hygiene["secrets"]

    iteration = 15 * min(n / 20, 1) + 10 * min(active_days / 5, 1)
    if total_code < 100:
        distribution, dist_detail = 15.0, "Too little code to judge how changes are distributed."
    elif n == 1:
        distribution, dist_detail = 0.0, "All code arrived in a single commit."
    else:
        distribution = 25 * (1 - max(0.0, share - 0.25) / 0.75)
        dist_detail = f"Largest commit holds {share:.0%} of added code ({top_add:,} lines)."
    spread = 0.0 if n < 2 else max(0.0, 15 * min(span_h / 72, 1) - 5 * burst)
    messages = 10 * (1 - generic) * (0.4 + 0.6 * min(avg_len / 30, 1))
    if tree_ok:
        hy = (7 * hygiene["readme"] + 6 * hygiene["dependency_manifest"] + 4 * hygiene["gitignore"]
              + 3 * hygiene["tests"] + (5 if not secrets and not hygiene["env_committed"] else 0))
        hy_detail = "README, dependency manifest, .gitignore, tests and secret-free history."
    else:
        hy, hy_detail = 12.0, "File tree unavailable; neutral score applied."

    comps = [
        ("iteration", "Iteration depth", iteration, 25, f"{n} commits across {active_days} active day(s)."),
        ("distribution", "Change distribution", distribution, 25, dist_detail),
        ("timing", "Time spread", spread, 15, f"History spans {span_h:.1f} h; {burst:.0%} of commits landed within 2 min of the previous one."),
        ("messages", "Commit messages", messages, 10, f"{generic:.0%} generic messages; average length {avg_len:.0f} chars."),
        ("hygiene", "Project hygiene", hy, 25, hy_detail),
    ]
    total = int(round(sum(c[2] for c in comps)))
    is_bulk = n >= 1 and top_add >= 1000 and share >= 0.6

    flags: list[dict[str, str]] = []
    if is_bulk:
        total = min(total, 45)
        flags.append({"severity": "critical", "title": "Bulk code dump detected",
                      "detail": f"One commit added {top_add:,} lines ({share:.0%} of all code in the analyzed window) with little surrounding history."})
    elif share >= 0.5 and top_add >= 500:
        flags.append({"severity": "warning", "title": "One commit dominates the history",
                      "detail": f"A single commit contains {share:.0%} of added code ({top_add:,} lines). Be ready to explain it."})
    if n == 1:
        flags.append({"severity": "warning", "title": "Single commit in window", "detail": "There is no iterative history to evaluate."})
    if n > 1 and span_h < 1:
        flags.append({"severity": "warning", "title": "Entire history within one hour", "detail": f"All {n} commits were made within {span_h * 60:.0f} minutes."})
    if generic >= 0.5:
        flags.append({"severity": "warning", "title": "Mostly generic commit messages", "detail": f"{generic:.0%} of messages look like defaults such as 'Update' or 'Add files via upload'."})
    if tree_ok:
        if not hygiene["readme"]:
            flags.append({"severity": "warning", "title": "README missing", "detail": "No README at the repository root."})
        if not hygiene["dependency_manifest"]:
            flags.append({"severity": "warning", "title": "No dependency manifest", "detail": "requirements.txt, pyproject.toml or package.json not found."})
        if not hygiene["tests"]:
            flags.append({"severity": "info", "title": "No tests found", "detail": "No test directory or test_*.py files detected."})
        if hygiene["env_committed"]:
            flags.append({"severity": "critical", "title": ".env file committed", "detail": "Environment files often contain credentials. Remove it and rotate any keys."})
    for s in secrets[:5]:
        flags.append({"severity": "critical", "title": f"Possible secret: {s['kind']}", "detail": f"{s['file']} ({s['ref']}) contains {s['preview']}. Rotate it and purge it from history."})
    if meta.get("fork"):
        flags.append({"severity": "warning", "title": "Repository is a fork", "detail": "History may include upstream authors, so commit authorship is not purely the submitter's."})
    contributors = len({c["author_key"] for c in commits})
    if contributors > 1:
        flags.append({"severity": "info", "title": f"{contributors} contributors", "detail": "Authorship is shared; viva questions should be asked per contributor."})
    if n >= 10 and active_days >= 3 and share < 0.4 and not is_bulk:
        flags.append({"severity": "good", "title": "Healthy iterative history", "detail": f"{n} commits over {active_days} days with no single dominant commit."})
    if total_commits and total_commits > n:
        flags.append({"severity": "info", "title": "Partial window analyzed", "detail": f"Analyzed the latest {n} of {total_commits:,} commits; earlier history was not inspected."})

    label, summary = _label(total)
    score = {
        "total": max(0, min(100, total)), "label": label, "summary": summary,
        "components": [{"key": k, "label": lb, "score": round(s, 1), "max": mx, "detail": d} for k, lb, s, mx, d in comps],
    }
    metrics = {"active_days": active_days, "span_hours": round(span_h, 1), "largest_share": round(share, 3),
               "largest_commit_additions": top_add, "total_code_additions": total_code}
    return score, flags, metrics


def _hygiene(paths: list[str]) -> dict[str, Any]:
    lower = [p.lower() for p in paths]
    base = [p.rsplit("/", 1)[-1] for p in lower]
    manifest_re = re.compile(r"requirements[\w.-]*\.txt|pyproject\.toml|pipfile|setup\.py|setup\.cfg|environment\.ya?ml|package\.json|cargo\.toml|go\.mod|pom\.xml|build\.gradle")
    manifest = min((paths[i] for i, b in enumerate(base) if manifest_re.fullmatch(b)), key=lambda p: (p.count("/"), p), default=None)
    test_files = [
        p for p, b in zip(lower, base)
        if "/tests/" in "/" + p or "/test/" in "/" + p or "__tests__" in p or b.startswith("test_")
        or b.endswith(("_test.py", ".test.js", ".test.ts", ".spec.ts", ".spec.js"))
    ]
    return {
        "readme": any(re.fullmatch(r"readme(\.\w+)?", p) for p in lower),
        "dependency_manifest": manifest is not None,
        "dependency_file": manifest,
        "gitignore": ".gitignore" in lower,
        "tests": bool(test_files),
        "test_files": len(test_files),
        "env_committed": any(b == ".env" or (b.startswith(".env.") and not b.endswith((".example", ".sample", ".template", ".dist"))) for b in base),
        "secrets": [],
    }


def _structure(paths: list[str]) -> list[str]:
    tops: Counter[str] = Counter(p.split("/")[0] for p in paths if "/" in p)
    root_files = sorted(p for p in paths if "/" not in p)
    lines = [f"{name}/ ({count} files)" for name, count in tops.most_common(15)]
    return lines + root_files[:15]


# --------------------------------------------------------------------------- orchestration


async def _safe_count(gh: GitHubClient, owner: str, repo: str) -> int | None:
    try:
        return await gh.count_commits(owner, repo)
    except GitHubError as exc:
        if exc.code == "empty_repo":
            raise
        return None


async def _safe_tree(gh: GitHubClient, owner: str, repo: str, branch: str) -> list[dict[str, Any]]:
    try:
        data = await gh.get_json(f"/repos/{owner}/{repo}/git/trees/{quote(branch, safe='/')}", params={"recursive": "1"})
    except GitHubError as exc:
        if exc.code == "rate_limited":
            raise
        return []
    return [t for t in data.get("tree", []) if t.get("type") == "blob"]


async def analyze_repository(gh: GitHubClient, owner: str, repo: str) -> AnalysisResult:
    warnings: list[str] = []
    meta = await gh.get_json(f"/repos/{owner}/{repo}")
    branch = meta.get("default_branch") or "HEAD"
    total_commits, listing, tree = await asyncio.gather(
        _safe_count(gh, owner, repo),
        gh.get_json(f"/repos/{owner}/{repo}/commits", params={"per_page": COMMIT_WINDOW}),
        _safe_tree(gh, owner, repo, branch),
    )
    if not isinstance(listing, list) or not listing:
        raise GitHubError(422, "This repository has no commits to analyze.", "empty_repo")

    sem = asyncio.Semaphore(DETAIL_CONCURRENCY)

    async def detail(sha: str) -> dict[str, Any]:
        async with sem:
            return await gh.get_json(f"/repos/{owner}/{repo}/commits/{sha}")

    results = await asyncio.gather(*(detail(c["sha"]) for c in listing), return_exceptions=True)
    raw_details = [r for r in results if isinstance(r, dict)]
    failures = [r for r in results if isinstance(r, Exception)]
    if not raw_details:
        raise failures[0] if failures and isinstance(failures[0], GitHubError) else GitHubError(502, "Could not load commit details from GitHub.")
    if failures:
        warnings.append(f"{len(failures)} of {len(results)} commits could not be loaded (likely GitHub rate limiting); results are partial.")

    commits = sorted((_normalize_commit(r) for r in raw_details), key=lambda c: c["dt"])
    paths = [t["path"] for t in tree]
    sizes = {t["path"]: t.get("size") for t in tree}
    tree_ok = bool(paths)
    if not tree_ok:
        warnings.append("Repository file tree could not be loaded; hygiene checks were skipped.")
    hygiene = _hygiene(paths)

    secrets: list[dict[str, str]] = []
    for c in commits:
        for f in c["files"]:
            if f["patch"] and not _NOISE_RE.search(f["filename"]):
                added = "\n".join(line[1:] for line in f["patch"].splitlines() if line.startswith("+") and not line.startswith("+++"))
                secrets.extend(scan_text(added, f["filename"], c["short"]))

    churn: Counter[str] = Counter()
    for c in commits:
        for f in c["files"]:
            churn[f["filename"]] += f["additions"] + f["deletions"]

    # AST pass over the most-changed Python files.
    candidates = sorted((p for p in paths if _py_candidate(p, sizes.get(p))), key=lambda p: (-churn.get(p, 0), -(sizes.get(p) or 0)))
    py_total = sum(1 for p in paths if p.endswith(".py"))
    fetch_sem = asyncio.Semaphore(DETAIL_CONCURRENCY)

    async def source(path: str) -> tuple[str, str | None]:
        async with fetch_sem:
            try:
                return path, await gh.get_text(f"/repos/{owner}/{repo}/contents/{quote(path, safe='/')}", params={"ref": branch})
            except GitHubError:
                return path, None

    fetched = await asyncio.gather(*(source(p) for p in candidates[:MAX_AST_FILES]))
    modules: list[dict[str, Any]] = []
    for path, text in fetched:
        if text is None:
            continue
        secrets.extend(scan_text(text, path, "HEAD"))
        parsed = analyze_python_source(path, text)
        if parsed:
            modules.append(parsed)
    if candidates and len(modules) < len(fetched):
        warnings.append(f"Parsed {len(modules)} of {len(fetched)} selected Python files; the rest failed to download or parse.")

    seen_secret: set[tuple[str, str]] = set()
    unique_secrets = []
    for s in secrets:
        key = (s["file"], s["preview"])
        if key not in seen_secret:
            seen_secret.add(key)
            unique_secrets.append(s)
    hygiene["secrets"] = unique_secrets[:20]

    index = {_module_name(m["path"]): m["path"] for m in modules if _module_name(m["path"])}
    local_roots = {p.split("/")[0].removesuffix(".py") for p in paths if p.endswith(".py") or "/" in p}
    edges: set[tuple[str, str]] = set()
    ext_files: Counter[str] = Counter()
    for m in modules:
        ext_seen: set[str] = set()
        for imp in m["imports"]:
            targets = _resolve_local(imp, m["path"], index)
            edges.update((m["path"], t) for t in targets)
            top = imp["module"].split(".")[0]
            if not targets and imp["level"] == 0 and top and top not in _STDLIB and top not in local_roots:
                ext_seen.add(top)
        ext_files.update(ext_seen)

    all_funcs = [(m["path"], f) for m in modules for f in m["functions"]]
    documented = sum(1 for _, f in all_funcs if f["has_docstring"])
    top_functions = sorted(all_funcs, key=lambda x: -x[1]["complexity"])[:6]
    hot = [p for p, _ in churn.most_common(10) if p in index.values()][:3]
    mermaid = build_mermaid(modules, edges, hot, paths)

    score, flags, metrics = evaluate(commits, hygiene, tree_ok, meta, total_commits)
    if not gh.authenticated and gh.rate_remaining is not None and gh.rate_remaining < 10:
        warnings.append(f"Only {gh.rate_remaining} unauthenticated GitHub API requests remain this hour. Configure GITHUB_TOKEN.")

    # public payload
    total_code = metrics["total_code_additions"]
    for c in commits:
        tags = []
        if c["code_additions"] >= 800 and total_code and c["code_additions"] >= 0.5 * total_code:
            tags.append("bulk")
        if _GENERIC_MSG.match(c["message"].strip().rstrip(".!")):
            tags.append("generic-message")
        if any(re.search(r"(^|/)(tests?/|test_)", f["filename"]) for f in c["files"]):
            tags.append("tests")
        c["tags"] = tags

    daily: dict[str, dict[str, int]] = defaultdict(lambda: {"commits": 0, "additions": 0, "deletions": 0})
    people: dict[str, dict[str, Any]] = {}
    for c in commits:
        d = daily[c["dt"].strftime("%Y-%m-%d")]
        d["commits"] += 1
        d["additions"] += c["additions"]
        d["deletions"] += c["deletions"]
        p = people.setdefault(c["author_key"], {"name": c["author"], "commits": 0, "additions": 0, "deletions": 0})
        p["commits"] += 1
        p["additions"] += c["additions"]
        p["deletions"] += c["deletions"]

    langs: Counter[str] = Counter(_LANG_BY_EXT[e] for p in paths if (e := os.path.splitext(p)[1].lower()) in _LANG_BY_EXT)
    public = {
        "repo": {
            "owner": owner, "name": meta.get("name", repo), "full_name": meta.get("full_name", f"{owner}/{repo}"),
            "url": meta.get("html_url", f"https://github.com/{owner}/{repo}"), "description": meta.get("description"),
            "default_branch": branch, "language": meta.get("language"), "stars": meta.get("stargazers_count", 0),
            "forks": meta.get("forks_count", 0), "is_fork": bool(meta.get("fork")), "topics": meta.get("topics") or [],
            "pushed_at": meta.get("pushed_at"),
        },
        "window": {
            "analyzed": len(commits), "total_commits": total_commits,
            "history_complete": bool(total_commits and total_commits <= len(commits)),
            "first_commit_at": commits[0]["dt"].isoformat(), "last_commit_at": commits[-1]["dt"].isoformat(),
            "span_hours": metrics["span_hours"], "active_days": metrics["active_days"],
        },
        "score": score,
        "flags": flags,
        "hygiene": {k: hygiene[k] for k in ("readme", "dependency_manifest", "dependency_file", "gitignore", "tests", "test_files", "env_committed", "secrets")},
        "commits": [
            {
                "sha": c["sha"], "short": c["short"], "message": c["message"], "author": c["author"],
                "date": c["dt"].isoformat(), "additions": c["additions"], "deletions": c["deletions"],
                "code_additions": c["code_additions"], "files_changed": len(c["files"]),
                "touched": c["touched"], "tags": c["tags"],
            }
            for c in commits
        ],
        "daily": [{"day": k, **v} for k, v in sorted(daily.items())],
        "contributors": [
            {**p, "share": round(p["commits"] / len(commits), 3)}
            for p in sorted(people.values(), key=lambda x: -x["commits"])
        ],
        "languages": [{"name": k, "files": v} for k, v in langs.most_common(6)],
        "ast": {
            "files_parsed": len(modules), "python_files_total": py_total,
            "functions": len(all_funcs), "classes": sum(len(m["classes"]) for m in modules),
            "documented_ratio": round(documented / len(all_funcs), 3) if all_funcs else 0.0,
            "avg_complexity": round(sum(f["complexity"] for _, f in all_funcs) / len(all_funcs), 1) if all_funcs else 0.0,
            "top_functions": [{"file": p, "name": f["name"], "lineno": f["lineno"], "complexity": f["complexity"], "loc": f["loc"]} for p, f in top_functions],
            "modules": [
                {"path": m["path"], "loc": m["loc"], "functions": len(m["functions"]), "classes": [c["name"] for c in m["classes"]][:8],
                 "function_names": [f["name"] for f in m["functions"]][:10]}
                for m in modules
            ],
            "external_packages": [{"name": k, "files": v} for k, v in ext_files.most_common(12)],
            "edges": sorted([list(e) for e in edges]),
        },
        "mermaid": mermaid,
        "warnings": warnings,
        "rate_limit": {"remaining": gh.rate_remaining, "limit": gh.rate_limit, "authenticated": gh.authenticated},
    }

    # compact, token-bounded evidence for the LLM
    ranked = sorted((c for c in commits if any(f["patch"] and not _NOISE_RE.search(f["filename"]) for f in c["files"])),
                    key=lambda c: -(c["additions"] + c["deletions"]))[:6]
    top_commits = []
    for c in sorted(ranked, key=lambda c: c["dt"]):
        pf = sorted((f for f in c["files"] if f["patch"] and not _NOISE_RE.search(f["filename"])),
                    key=lambda f: (not f["filename"].endswith(".py"), -f["additions"]))[:2]
        top_commits.append({
            "sha": c["short"], "date": c["dt"].strftime("%Y-%m-%d %H:%M"), "author": c["author"], "message": c["message"],
            "additions": c["additions"], "deletions": c["deletions"], "files": [f["filename"] for f in c["files"]][:6],
            "touched": [f"{t['file']}::{t['name']}({t['kind']})" for t in c["touched"]][:8],
            "patches": [{"file": f["filename"], "excerpt": f["patch"][:PATCH_EXCERPT_CHARS]} for f in pf],
        })
    ai_context = {
        "repo": {"name": public["repo"]["full_name"], "description": public["repo"]["description"], "language": public["repo"]["language"], "topics": public["repo"]["topics"]},
        "verified_metrics": {
            "commits_analyzed": len(commits), "total_commits_in_repo": total_commits, "active_days": metrics["active_days"],
            "contributors": len(people), "lines_added_in_window": sum(c["additions"] for c in commits),
            "lines_deleted_in_window": sum(c["deletions"] for c in commits), "python_files_parsed": len(modules),
            "functions": len(all_funcs), "classes": public["ast"]["classes"],
            "docstring_coverage_pct": round(public["ast"]["documented_ratio"] * 100), "test_files": hygiene["test_files"],
            "authenticity_score": score["total"], "largest_commit_share_pct": round(metrics["largest_share"] * 100),
        },
        "tech_detected": [e["name"] for e in public["ast"]["external_packages"]],
        "languages": [f"{l['name']} ({l['files']} files)" for l in public["languages"]],
        "dependency_file": hygiene["dependency_file"],
        "structure": _structure(paths),
        "modules": [{"path": m["path"], "classes": m["classes"], "functions": m["function_names"][:6]} for m in public["ast"]["modules"][:10]],
        "recent_commits": [f"{c['short']} {c['message'][:70]}" for c in commits[-15:]],
        "top_commits": top_commits,
        "commit_index": {c["sha"]: [f["filename"] for f in c["files"]] for c in commits},
        "top_shas": [next(c["sha"] for c in commits if c["short"] == t["sha"]) for t in top_commits],
    }
    return AnalysisResult(public=public, ai_context=ai_context)


async def fetch_commit_for_grading(gh: GitHubClient, owner: str, repo: str, sha: str, file_hint: str) -> dict[str, Any]:
    data = await gh.get_json(f"/repos/{owner}/{repo}/commits/{sha}")
    files = data.get("files") or []
    picked = [f for f in files if f.get("filename") == file_hint and f.get("patch")]
    if not picked:
        picked = [f for f in files if f.get("patch") and not _NOISE_RE.search(f.get("filename", ""))][:3]
    text = "\n\n".join(f"### {f['filename']}\n{f['patch']}" for f in picked)[:GRADE_PATCH_CHARS]
    message = ((data.get("commit") or {}).get("message") or "").strip().splitlines()
    return {
        "message": message[0][:200] if message else "",
        "files": [f.get("filename", "") for f in files][:10],
        "patch": text or "(no textual patch available; the change may be binary or very large)",
    }
