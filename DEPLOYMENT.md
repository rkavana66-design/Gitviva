# GitViva deployment guide

## 0. Local run
```bash
# backend
cd backend && python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env        # fill GROQ_API_KEY (or GEMINI_API_KEY) and GITHUB_TOKEN
uvicorn main:app --reload --port 8000

# frontend (new terminal)
cd frontend && npm install
cp .env.local.example .env.local
npm run dev                 # http://localhost:3000
```

## 1. Get the keys
- **Groq** (free): console.groq.com -> API Keys -> Create. Paste into `GROQ_API_KEY`.
- **Gemini** (alternative): aistudio.google.com/apikey -> `GEMINI_API_KEY`, and set `LLM_PROVIDER=gemini`.
- **GitHub token**: GitHub -> Settings -> Developer settings -> Personal access tokens -> Fine-grained -> public repositories, no permissions. Raises the limit from 60 to 5,000 requests/hour. One analysis uses about 40 requests, so without a token you get roughly one analysis per hour.

## 2A. Backend on Render
1. Push this repo to GitHub.
2. Render -> New -> **Web Service** -> pick the repo.
3. Root Directory: `backend`. Runtime: Python 3.
4. Build command: `pip install -r requirements.txt`
5. Start command: `uvicorn main:app --host 0.0.0.0 --port $PORT`
6. Environment: `PYTHON_VERSION=3.11.9`, `GROQ_API_KEY`, `GITHUB_TOKEN`, `ALLOWED_ORIGINS=https://<your-app>.vercel.app`
7. Deploy, then open `https://<service>.onrender.com/health`. It should show `"status":"ok"`.
Free instances sleep after inactivity; the first request can take ~50 s. A `render.yaml` blueprint is included.

## 2B. Backend on Hugging Face Spaces (alternative)
1. huggingface.co -> New Space -> SDK **Docker** -> Blank.
2. Upload the contents of `backend/` to the Space root, plus a `README.md` that starts with:
   ```
   ---
   title: GitViva API
   emoji: 🧪
   sdk: docker
   app_port: 7860
   ---
   ```
3. Space -> Settings -> Variables and secrets: add `GROQ_API_KEY`, `GITHUB_TOKEN` (secrets) and `ALLOWED_ORIGINS` (variable).
4. Your API URL is `https://<user>-<space>.hf.space`. Check `/health`.

## 3. Frontend on Vercel
1. Vercel -> Add New -> Project -> import the repo.
2. **Root Directory: `frontend`**. Framework preset: Next.js (auto-detected).
3. Environment variable: `NEXT_PUBLIC_API_URL=https://<your-backend-url>` (no trailing slash).
4. Deploy. Copy the production URL.
5. Go back to the backend and set `ALLOWED_ORIGINS` to that exact URL (no trailing slash), then redeploy/restart the backend.
   To also allow preview deployments: `ALLOWED_ORIGIN_REGEX=https://gitviva-.*\.vercel\.app`.
6. Changing `NEXT_PUBLIC_API_URL` requires a Vercel redeploy, because it is inlined at build time.

## Troubleshooting
| Symptom | Fix |
|---|---|
| "Cannot reach the GitViva API" | Wrong `NEXT_PUBLIC_API_URL`, backend asleep, or CORS: check `ALLOWED_ORIGINS` matches the Vercel URL exactly. |
| "GitHub API rate limit reached" | Add `GITHUB_TOKEN` on the backend. |
| README / Viva tabs say unavailable | LLM key missing or provider rate-limited; click Re-analyze. |
| Groq 429 errors | Free tier is about 12k tokens/min. Wait a minute, or set `LLM_PROVIDER=gemini`. |
