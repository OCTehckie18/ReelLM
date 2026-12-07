# ReelLM

Turn your study PDFs and notes into short, swipeable reels that cite the page they came from.
Docs: [PRD](docs/PRD.md) · [Architecture](docs/ARCHITECTURE.md) · [Design](docs/DESIGN.md) · [Security](docs/SECURITY.md) · [Test plan](docs/TEST_PLAN.md) · [Deploy](docs/DEPLOY.md)

**Status (Day 3 of 3):** sign-in, notebooks, PDF/text upload and ingestion (page text → chunks → local embeddings → pgvector), reel generation (outline → series plan → script → checks → verify → media), the reel player (narration, word captions, equations, quizzes, citation page viewer), grounded chat with page citations, and account deletion work. Deployment steps are in [docs/DEPLOY.md](docs/DEPLOY.md).

## Layout

```
apps/web        Next.js 16 app: UI, API routes, Google sign-in (Supabase)
apps/worker     BullMQ worker: ingest (parse PDF in an isolated thread, chunk, embed), reel generation,
                chat answers (retrieve top-6 chunks, answer with citations) and account deletion
packages/core   Pure logic: chunker, file checks, schemas, prompts, reel validators, series planning
packages/llm    LLMProvider interface, Groq provider and an offline mock
packages/config Env parsing (Zod) and limits
packages/db     SQL migrations + runner
```

## One-time setup

1. **Supabase** — create a free project at supabase.com.
   - Project Settings → API: copy the URL, `anon` key and `service_role` key.
   - Project Settings → Database → Connection string (Session pooler): copy it as `DATABASE_URL`.
2. **Google sign-in**
   - Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID (Web application).
   - Authorised redirect URI: `https://<your-project>.supabase.co/auth/v1/callback`.
   - Supabase → Authentication → Sign In / Providers → Google: paste the client ID and secret, enable.
   - Supabase → Authentication → URL Configuration: Site URL `http://localhost:3417`; add `http://localhost:3417/auth/callback` (and your deployed URL later) to Redirect URLs.
3. **Env** — `cp .env.example .env.local` and fill in the values. Generate `LOG_SALT` with `openssl rand -hex 32`.
4. **Install and migrate**
   ```bash
   pnpm install
   pnpm db:migrate        # tables, RLS policies, the private `sources` bucket and chat retrieval
   ```

## Run locally

```bash
docker compose up -d redis   # Redis for the job queue
pnpm dev                     # web on http://localhost:3417 + worker
```

The first ingest downloads the embedding model (~25 MB) into `.cache/models`.

- **LLM:** `LLM_PROVIDER=mock` generates placeholder reels offline. For real reels set `LLM_PROVIDER=groq`, `GROQ_API_KEY` and the four `LLM_MODEL_*` names, or run a local model with `LLM_PROVIDER=ollama` (install [Ollama](https://ollama.com), `ollama pull <model>`, set `LLM_MODEL_*` to that name and `REEL_CONCURRENCY=1`). Reading a PDF never uses an LLM: parsing and embeddings always run locally.
- **Backgrounds:** set `PIXABAY_API_KEY` for stock video; without it every scene uses a gradient.
- **Music:** put CC0/royalty-free MP3s in `apps/web/public/music/` and list them in `manifest.json` as
  `{ "file", "title", "artist", "mood": "calm|focus|upbeat", "bpm", "duration_s", "license", "source_url" }`.
  An empty manifest means narration only.
- Browsers block audio until a tap, so the feed shows **Tap for sound** first; captions play either way.

Or run everything in containers: `docker compose --env-file .env.local up --build` (Compose only reads `.env` by default, and the web build needs the `NEXT_PUBLIC_*` values).

The dev port is set in `apps/web/package.json`; if you change it, update `APP_ORIGIN` and the Supabase redirect URLs too.

## Checks

```bash
pnpm lint && pnpm typecheck && pnpm test
pnpm build && pnpm check:secrets   # no server key in the browser bundle (S-07)
```

**Mini-eval** after a source finishes: `pnpm eval <sourceId>` checks that every citation points at a real chunk and writes a 10-scene groundedness spot-check sheet to `tests/eval/reports/` (git-ignored, since it quotes your notes).

Database + RLS tests need a throwaway pgvector Postgres (never Supabase):

```bash
docker run -d --rm --name reellm-testdb -e POSTGRES_PASSWORD=postgres -p 54329:5432 pgvector/pgvector:pg15
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:54329/postgres pnpm test
```
