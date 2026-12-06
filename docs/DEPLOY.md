# Deploying ReelLM

Three pieces run in production. Supabase is already hosted (ADR-012).

| Piece | What it does | Where (PRD §10) |
|---|---|---|
| Web (`apps/web`) | Next.js pages and API routes | Vercel |
| Worker (`apps/worker`) | Ingest, reel generation, chat answers, account deletion | Any host that runs a long-lived Docker container: Railway, Render, Fly.io, a VM |
| Redis | Job queue shared by web and worker | Upstash, or the worker host's Redis add-on |

Free-tier terms change often. Check each provider's current limits before you pick. Two things matter here:

- **The worker must stay running.** It holds queue connections and the embedding model in memory. Hosts that sleep idle services will delay jobs until they wake.
- **BullMQ sends Redis commands continuously**, even when idle. If your Redis plan counts commands per day, it can run out. A Redis on the same host as the worker avoids this.

If no free worker host fits, the fallback is the local Docker demo (`docker compose --env-file .env.local up --build`).

## 1. Redis

Create a Redis database and copy its URL. Use the TLS form (`rediss://…`) when offered. Both web and worker use the same `REDIS_URL`.

## 2. Worker

Build from the repo root with the `worker` target of the [Dockerfile](../Dockerfile):

```
docker build --target worker -t reellm-worker .
```

Most hosts can build this for you: point them at the repo, Dockerfile path `Dockerfile`, target `worker`.

Environment variables (see [.env.example](../.env.example)):

```
SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, REDIS_URL, LOG_SALT,
LLM_PROVIDER=groq, GROQ_API_KEY, LLM_MODEL_SCRIPT, LLM_MODEL_VERIFY, LLM_MODEL_CHAT, GROQ_RPM,
PIXABAY_API_KEY (optional), REEL_CONCURRENCY (optional), MODEL_CACHE_DIR=/models
```

Give it about 1 GB of memory: the PDF parser thread is capped at 512 MB and the embedding model needs some too. Mount a volume at `/models` if the host supports it, so the ~25 MB model isn't downloaded on every restart.

The worker logs `worker started` with the queue names when it is ready.

## 3. Web on Vercel

1. Import the GitHub repo in Vercel.
2. **Root Directory:** `apps/web`. Vercel detects Next.js and the pnpm workspace.
3. Environment variables:
   ```
   NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, REDIS_URL, APP_ORIGIN=https://<your-app>.vercel.app
   ```
   Do **not** add `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY` or `DATABASE_URL` to the web project. The web app doesn't need them.
4. Deploy. Chat and account deletion wait for the worker, so those routes set `maxDuration = 60`; make sure your Vercel plan allows that function duration.

## 4. Supabase

1. Run migrations once from your machine: `pnpm db:migrate` (uses `DATABASE_URL` from `.env.local`).
2. Authentication → URL Configuration: set **Site URL** to the Vercel URL and add `https://<your-app>.vercel.app/auth/callback` to **Redirect URLs**. Keep the localhost entries for local development.
3. Google Cloud OAuth client: no change; its redirect URI is the Supabase callback, not your app.

## 5. Check

- Open the site, sign in with Google, create a notebook, upload a short PDF.
- The source should move through Reading → Finding topics → Writing first reels.
- Ask a question in the Chat tab.
- After building locally, `pnpm check:secrets` confirms no server key is in the browser bundle (CI runs it too).
