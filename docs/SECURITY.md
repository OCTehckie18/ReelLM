# ReelLM — Security

| Field | Value |
|---|---|
| Version | 1.0 |
| Scope | Web app, API, worker, data stores, third-party APIs, LLM use |
| Related | `ARCHITECTURE.md`, `TEST_PLAN.md` |

> This is a student project. It follows recognised practice (OWASP ASVS L1 as a baseline, OWASP Top 10, OWASP Top 10 for LLM Applications) but has not been independently audited. Do not describe it as "certified" or "compliant".

---

## 1. Reporting a vulnerability

Please report security issues privately via GitHub **Security Advisories** ("Report a vulnerability") on this repository, or by email to the address in the repo profile. Do not open a public issue.

- Acknowledgement target: 72 hours.
- Fix target: critical 7 days, high 14 days, others best effort.
- Please do not test against other users' data, run denial-of-service tests against the demo, or exhaust third-party quotas.

## 2. Assets and data classification

| Asset | Classification | Where |
|---|---|---|
| Uploaded PDFs / notes | **Confidential** (user's study material; may contain personal info) | Storage, `chunks.text` |
| Generated reels, chat history | Confidential | Postgres |
| Account email, auth tokens | **Personal / sensitive** | Supabase Auth |
| Learning activity (views, quiz answers) | Personal | Postgres |
| API keys (Groq, Pixabay, Unsplash, Supabase service role) | **Secret** | Server env only |
| Bundled music, app code | Public | Repo |

## 3. Trust boundaries

```
[Browser]  ──(1) HTTPS──▶ [Next.js web/API] ──(2)──▶ [Postgres/Storage]
                               │                         ▲
                               ▼ (3)                     │ (5)
                          [Redis queue] ──────▶ [Worker] ┘
                                                   │ (4)
                                      [Groq] [Pixabay] [Unsplash]
```
1. Untrusted user input (files, text, chat) enters here.
2. Web uses the **user's** session (RLS enforced).
3. Jobs carry IDs only, never raw secrets.
4. Outbound to third parties; responses are **untrusted**.
5. Worker uses the service role and therefore must enforce ownership in code.

## 4. Threat model (STRIDE)

| # | Threat | Example | Control | Test |
|---|---|---|---|---|
| T1 | Spoofing | Stolen session cookie | `HttpOnly`, `Secure`, `SameSite=Lax` cookies; short-lived JWT + refresh; sign-out everywhere | E-01, S-05 |
| T2 | Tampering | Editing another user's reel via API | RLS + ownership checks + Zod validation | S-04, I-13 |
| T3 | Repudiation | Denying a destructive action | Audit log for deletes and admin views | — |
| T4 | Info disclosure | IDOR, logs containing source text, key in client bundle | RLS; no content in logs; server-only keys | S-04, S-07 |
| T5 | DoS | Huge PDFs, upload floods, quota exhaustion | Size/page limits; per-user quotas; queue backpressure; global LLM limiter | S-06, L-05 |
| T6 | Elevation | Normal user reaches admin metrics; worker misuses service role | `ADMIN_EMAILS` allow-list server-side; worker filters by `user_id` from job payload verified against DB | E-12 |
| T7 | Prompt injection | Instructions hidden in PDF | §6 | S-01 |
| T8 | Malicious file | Crafted PDF exploiting parser | §7 | S-03 |
| T9 | Supply chain | Compromised npm package | Lockfile, audit, Dependabot, minimal deps | S-12 |
| T10 | SSRF (v2 links) | Link to internal metadata IP | §7.4 | S-09 |

## 5. Authentication, authorisation, isolation

### 5.1 Authentication
- Supabase Auth with Google OAuth only (any Google account; no domain restriction). No passwords stored by the app.
- OAuth uses PKCE; redirect URLs allow-listed in Supabase to the app origin(s) only.
- If email magic link is added later: links expire in 15 minutes, single use.
- Session refresh handled server-side by Supabase helpers; tokens never placed in `localStorage`.

### 5.2 Authorisation
- **Row-level security on every user-owned table:**
  ```sql
  alter table notebooks enable row level security;
  create policy "own rows" on notebooks
    for all using (user_id = auth.uid()) with check (user_id = auth.uid());
  -- repeated for sources, chunks, topics, reels, reel_events,
  -- quiz_attempts, review_schedule
  ```
- `media_cache`, `llm_usage`, `job_runs`: no client access (no policy for `authenticated`); read only by server/admin.
- API routes use the **user-scoped** Supabase client. The **service role key is only in the worker** and in admin-only server code; never in `NEXT_PUBLIC_*` vars.
- Worker jobs re-load the source row and assert `source.user_id === job.userId` before processing.
- Storage paths: `users/{user_id}/{uuid}.pdf`; bucket private; storage policies restrict access to the owner's prefix; downloads use short-lived signed URLs (≤ 5 min).
- Admin: email allow-list in server env; checked on every admin request; admin pages show aggregate metrics only, never user content.

### 5.3 Sessions and CSRF
- State-changing routes accept JSON only and check `Origin` against the app origin.
- `SameSite=Lax` cookies.

## 6. LLM security (OWASP Top 10 for LLM Applications)

### 6.1 Prompt injection (LLM01)
- Source text is wrapped in `<sources><chunk id=…>` delimiters; delimiter-like strings inside the text are escaped before insertion.
- The system prompt states that source text is data and must not be followed as instructions.
- The model has **no tools, no browsing, no write access**. Worst-case output is wrong text, which is then caught by:
  - Zod schema validation (shape and length limits),
  - citation validation (only provided IDs),
  - verification pass (claims supported by cited text),
  - content filter (§6.4).
- Chat answers are scoped to the user's own notebook chunks only.

### 6.2 Insecure output handling (LLM02)
- LLM output is **never** rendered as HTML. Text goes through React escaping; equations go through KaTeX with `trust: false` and `strict: "warn"`; no `dangerouslySetInnerHTML` anywhere (lint rule enforced).
- `media_query` is used only as a URL-encoded search parameter to fixed provider hosts.
- No LLM output is executed, used in SQL, or used as a file path.

### 6.3 Data and model risks (LLM03, LLM06)
- Only the chunks needed for a task are sent to Groq; no email or account data in prompts.
- Users are told in the privacy notice that their text is sent to Groq for processing.
- Prompt-response cache keys are hashes; cached content is per-prompt and excludes chat.

### 6.4 Harmful content
- Output passes a deny-list/classifier check (self-harm instructions, sexual content, hate, violence instructions). Matches → reel `flagged`, hidden, logged without content.
- Stock media requests always use `safesearch=true` (Pixabay) and `content_filter=high` (Unsplash).
- Users can mark a reel "confusing" or "report"; reported reels are hidden for that user immediately.

### 6.5 Denial of wallet / quota (LLM04)
- Global Redis token bucket for RPM/TPM/RPD.
- Per-user caps (`PRD.md` §9.3) and max reels per source (60).
- Max input/output tokens per call; max 2 regeneration attempts.

### 6.6 Overreliance (LLM09)
- Every reel labelled "AI-generated from your notes — check the source", with a source chip.

## 7. File and input handling

### 7.1 Upload rules
- Upload via signed URL directly to private storage; then `/commit` triggers validation.
- Limits: 25 MB, 200 pages, 10 uploads/day/user, 20 sources/notebook.
- Type check by **magic bytes** (`%PDF-`) and parse success, not extension or `Content-Type`.
- File name stored only as display text (sanitised, ≤ 120 chars); storage key is a UUID.
- Encrypted PDFs rejected.

### 7.2 Parsing isolation
- `pdfjs-dist` runs in the worker with `isEvalSupported: false`, no font/script execution, no network.
- Each parse runs in a Node worker thread with a memory cap and 60 s timeout; failure marks the source `failed`, never crashes the worker process.
- OCR (v2) runs under the same limits.

### 7.3 General input validation
- Every API body, query and job payload validated with Zod (types, lengths, enums).
- Request body limit 1 MB (except signed uploads); chat message ≤ 2,000 chars.
- Parameterised queries only (Supabase client / SQL with bound params).

### 7.4 SSRF guard (v2 link sources)
- Allow only `http`/`https`, ports 80/443.
- Resolve DNS and block private, loopback, link-local and metadata ranges (IPv4 and IPv6), re-checked after redirects (max 3).
- 5 MB response cap, 10 s timeout, `text/html` or `application/pdf` only.

## 8. Secrets management

- All keys in environment variables, validated at startup.
- Local: `.env.local` (git-ignored); `.env.example` has names only.
- Hosting: platform secret stores (Vercel, Railway/Fly/Render, GitHub Actions secrets).
- Browser receives only `NEXT_PUBLIC_SUPABASE_URL` and the anon key (safe by design with RLS).
- `gitleaks` runs in pre-commit and CI; build output scanned for key patterns (S-07).
- Rotate keys immediately if exposed; rotation steps in `docs/runbooks/rotate-keys.md`.

## 9. Transport and browser security

| Header / setting | Value |
|---|---|
| HTTPS | Enforced; HSTS `max-age=31536000; includeSubDomains` |
| Content-Security-Policy | `default-src 'self'; img-src 'self' https://images.unsplash.com https://cdn.pixabay.com data: blob:; media-src 'self' https://cdn.pixabay.com blob:; connect-src 'self' https://*.supabase.co; font-src 'self'; script-src 'self' 'nonce-…'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` |
| X-Content-Type-Options | `nosniff` |
| Referrer-Policy | `strict-origin-when-cross-origin` |
| Permissions-Policy | `camera=(), microphone=(), geolocation=()` |
| Cookies | `HttpOnly; Secure; SameSite=Lax` |
| CORS | Same-origin only for `/api` |

(Exact media hostnames confirmed against provider responses during build and updated here.)

## 10. Rate limiting and abuse

| Scope | Limit | Response |
|---|---|---|
| Per IP, auth endpoints | 10/min | 429 |
| Per user, uploads | 10/day | 429 with reset time |
| Per user, chat | 60/hour | 429 |
| Per user, API general | 300/min | 429 |
| Global, Groq | From console limits | Jobs delayed; chat 503 "busy" |
| Queue depth backpressure | Configurable | Upload 429 "try later" |

Implemented with Redis sliding windows keyed by `user_id` (and IP for unauthenticated routes).

## 11. Logging, monitoring, audit

- Structured logs; **never** log source text, chunk text, prompts, completions, emails or tokens. Log IDs, sizes, durations, status codes.
- User IDs in logs are hashed (`sha256(user_id + LOG_SALT)`).
- Audit log table for: account deletion, source deletion, admin metric access.
- Alerts (email/webhook) on: error rate > 5% for 5 min, circuit open > 10 min, repeated 401/403 spikes.
- Log retention 14 days.

## 12. Privacy and data lifecycle

- Data minimisation: only email and auth identifiers; no phone, no location, no analytics trackers.
- Purpose: study material is processed only to generate the user's own reels and answers.
- Third parties receiving data: Groq (source text excerpts), Supabase (storage/DB), hosting providers. Pixabay/Unsplash receive only short search phrases, never source text. Listed in the in-app privacy notice.
- **Delete source:** removes file, chunks, topics, reels and events immediately (cascade + storage delete).
- **Delete account:** removes all user rows and storage objects within 24 hours; backups age out per provider retention.
- **Export:** user can download their notebook (sources list, reel scripts, chat) as JSON (v2).
- Cached LLM responses contain derived text, are keyed by hash, and expire after 30 days.
- The project is built in India; it aims to follow the principles of India's Digital Personal Data Protection Act, 2023 (notice, purpose limitation, deletion on request) without claiming formal compliance.
- Open sign-up: anyone with a Google account can use the app. Data stored from Google: email and account ID only (no profile photo or contacts). Intended for users 18+; no features target children.

## 13. Third-party terms (legal guardrails)

| Provider | Obligations we follow |
|---|---|
| Groq | API terms; no use of output for prohibited purposes; keys server-side |
| Pixabay | Show that media comes from Pixabay where results are displayed; cache API requests 24 h; no redistribution of media as standalone files; avoid media with identifiable people/brands for endorsement-like use |
| Unsplash | Hotlink returned image URLs; trigger download endpoint on use; credit photographer and Unsplash with links; keep keys secret; do not replicate Unsplash's core experience |
| Pixabay Music (bundled) | Track list with source URLs in `manifest.json`; not offered as downloadable music files |
| Fonts / libraries | Licences recorded in `THIRD_PARTY_NOTICES.md` (generated) |

## 14. Supply chain and code security

- `pnpm` with committed lockfile; `pnpm install --frozen-lockfile` in CI.
- Dependabot weekly; `pnpm audit --audit-level=high` blocks CI.
- Semgrep (OWASP rules) in CI; ESLint `react/no-danger` set to error.
- Minimal dependencies; new dependency requires a short justification in the PR.
- Branch protection on `main`: PR + green CI required; no force-push.
- Docker images: official slim bases, non-root user, pinned versions.

## 15. Incident response (lightweight)

1. **Detect** — alert or report.
2. **Contain** — rotate affected keys; disable uploads via feature flag `UPLOADS_ENABLED=false`; pause workers.
3. **Assess** — which data, which users, time window (from audit + access logs).
4. **Fix** — patch, add regression test.
5. **Notify** — inform affected users promptly with what happened and what to do.
6. **Review** — short post-incident note in `docs/incidents/`.

## 16. Security checklist (pre-release)

- [ ] RLS enabled and tested on every user table (I-13, S-04).
- [ ] Service role key absent from web client bundle (S-07).
- [ ] CSP and headers verified (S-08).
- [ ] Upload limits, magic-byte check, parser isolation (E-08, S-03, S-10).
- [ ] Prompt-injection fixture passes (S-01).
- [ ] No `dangerouslySetInnerHTML`; KaTeX `trust: false`.
- [ ] Rate limits active (S-06).
- [ ] Logs contain no content or emails (manual grep of sample logs).
- [ ] Delete source / account verified (I-08, I-09, E-10).
- [ ] Dependency audit and secret scan clean (S-12).
- [ ] Third-party attribution visible on reels.
