# ReelLM — Product Requirements Document (PRD)

| Field | Value |
|---|---|
| Product | ReelLM — "NotebookLM + Reels" |
| Version | 1.1 (3-day delivery scope; see §10) |
| Status | Building — deadline Fri 4 Dec 2026 |
| Owner | Project author (solo) |
| Type | College project / portfolio project, designed to scale |
| Related docs | `ARCHITECTURE.md`, `DESIGN.md`, `TEST_PLAN.md`, `SECURITY.md` |

---

## 1. Summary

ReelLM turns a student's own study material (PDFs, typed notes, links) into a vertical, swipeable feed of short "reels". Each reel teaches one idea in 20–45 seconds using a stock video or photo background, large animated captions, a browser voiceover and royalty-free music. Every reel shows the page it came from. A notebook side lets the student chat with their sources, review quizzes and revisit weak topics.

The project runs at **zero running cost** on free tiers and is built so that each part can be scaled out, with evidence (load tests, metrics) that it does.

## 2. Problem

- Dense PDFs (e.g. quantum mechanics notes) are hard to start and easy to abandon.
- Students already spend hours in short-video feeds; study tools do not use that format.
- AI study tools (NotebookLM and similar) produce text, audio or long videos, not short, repeatable, swipeable lessons.
- Generic educational reels are not about *your* syllabus and cannot be traced to a source.

## 3. Goals and non-goals

### 3.1 Goals
| ID | Goal | Measure |
|---|---|---|
| G1 | Turn any text PDF into a playable reel series | First reel playable ≤ 60 s after upload of a 20-page PDF (target, on free tier) |
| G2 | Keep content grounded in the source | 100% of reels carry ≥ 1 valid citation; ≥ 90% pass the verification check on the evaluation set |
| G3 | Make learning active, not passive | Every topic series includes ≥ 1 quiz reel; wrong answers rescheduled |
| G4 | Zero running cost | All providers on free tiers; no paid API required to run |
| G5 | Demonstrate scalability | Horizontal worker scaling shown by a load test; metrics page live |
| G6 | Accessible to everyone | WCAG 2.2 AA on all screens; captions always available; full keyboard use |

### 3.2 Non-goals (explicitly out of scope)
- A public social network: no following, public profiles, comments, or sharing reels with strangers.
- Trending/commercial music (Instagram/TikTok licensed audio). Only bundled royalty-free tracks.
- AI-generated video (text-to-video models) or AI image generation.
- Native iOS/Android apps (the PWA is installable instead).
- Paid plans, billing, ads.
- Teacher/classroom management features.
- Generating content not grounded in uploaded sources ("teach me anything").
- Real-time collaboration on notebooks.

## 4. Users and personas

| Persona | Description | Key need |
|---|---|---|
| **Priya, undergrad (primary)** | Physics student, studies on her phone between classes, uploads lecture PDFs | Understand a chapter quickly; revise before tests |
| **Arjun, exam aspirant** | Preparing for a competitive exam with large PDFs | Bite-size revision, spaced repetition of mistakes |
| **Meera, low-vision learner** | Uses screen magnification and a screen reader | Captions, transcripts, high contrast, no motion dependency |
| **Recruiter / interviewer (secondary)** | Evaluates the project | Clear architecture, tests, measurable scaling evidence |

## 5. User stories

Priority: **P0** = MVP must-have, **P1** = v2, **P2** = nice-to-have.

### 5.1 Accounts and notebooks
| ID | Story | Priority |
|---|---|---|
| US-01 | As anyone with a Google account, I can sign up / sign in with Google. (Email magic link: later, optional.) | P0 |
| US-02 | I can create a notebook per subject and rename or delete it. | P0 |
| US-03 | I can delete my account and all my data. | P0 |

### 5.2 Sources
| ID | Story | Priority |
|---|---|---|
| US-10 | I can upload a PDF (≤ 25 MB, ≤ 200 pages). | P0 |
| US-11 | I can paste typed notes (≤ 50,000 characters). | P0 |
| US-12 | I can add a web link; the app fetches readable text. | P1 |
| US-13 | Scanned PDFs are read with OCR. | P1 |
| US-14 | I can see each source's processing status (queued → reading → planning → ready / failed). | P0 |
| US-15 | I can remove a source; reels from it are removed too. | P0 |

### 5.3 Reels
| ID | Story | Priority |
|---|---|---|
| US-20 | After upload, the app splits my material into topics and creates a series per topic. | P0 |
| US-21 | I can swipe vertically through reels (touch, mouse wheel, keyboard arrows). | P0 |
| US-22 | Each reel has a hook, 3–6 scenes, a takeaway, a stock background, captions, voiceover and music. | P0 |
| US-23 | Each reel shows a source chip ("notes.pdf · p. 14"); tapping it opens the source text at that page. | P0 |
| US-24 | I can like, save, replay, and mark "confusing". | P0 |
| US-25 | Equations render properly (KaTeX) on reel scenes. | P0 |
| US-26 | I can choose dark or light background style per notebook. | P1 |
| US-27 | I can choose a music mood (calm / focus / upbeat) or mute music. | P0 |
| US-28 | I can regenerate a reel I marked confusing. | P1 |
| US-29 | I can export a reel as MP4. | P2 |

### 5.4 Quizzes and review
| ID | Story | Priority |
|---|---|---|
| US-30 | Each series includes quiz reels (multiple choice, 3–4 options) with an explanation. | P0 |
| US-31 | Wrong answers return later using spaced repetition. | P1 |
| US-32 | I can see a "Review" feed with reels due today. | P1 |

### 5.5 Notebook chat
| ID | Story | Priority |
|---|---|---|
| US-40 | I can ask questions about my sources and get answers with citations. | P0 |
| US-41 | If the answer is not in my sources, the app says so instead of guessing. | P0 |
| US-42 | From a reel, I can tap "Ask" and the chat opens with that reel's context. | P1 |
| US-43 | I can generate a summary and flashcards for a notebook. | P1 |

### 5.6 Operator / portfolio
| ID | Story | Priority |
|---|---|---|
| US-50 | As the operator, I can see a metrics page: queue depth, stage timings, tokens used, failure rates. | P0 |
| US-51 | I can run the whole stack locally with one command (Docker Compose). | P0 |
| US-52 | I can run a load test and get a report. | P1 |

## 6. Functional requirements

### 6.1 Ingestion
- FR-1.1 Accept `application/pdf` and plain text; verify by magic bytes, not just extension.
- FR-1.2 Extract text per page, keep page numbers.
- FR-1.3 Split into chunks of ~500–800 tokens with ~80-token overlap, never crossing a page boundary without recording both pages.
- FR-1.4 Embed chunks locally (`all-MiniLM-L6-v2`, 384 dimensions) and store in pgvector.
- FR-1.5 Deduplicate by SHA-256 of the file and of each chunk; reuse existing results.
- FR-1.6 Reject PDFs that are encrypted, over limits, or contain no extractable text (until OCR in v2), with a clear message.

### 6.2 Planning and scripting
- FR-2.1 Build a topic outline (5–15 topics per source, each linked to chunk IDs).
- FR-2.2 For each topic, plan a series of 3–6 reels (concept reels + ≥ 1 quiz reel).
- FR-2.3 Generate each reel as structured JSON validated against the Reel Script schema (`ARCHITECTURE.md` §6).
- FR-2.4 The LLM receives **only** the relevant chunks; output must cite chunk IDs that were provided.
- FR-2.5 Run a verification pass; reels failing verification are regenerated once, then flagged and hidden.
- FR-2.6 Generate the first 3 reels of the first topic with priority so the feed opens quickly.

### 6.3 Media
- FR-3.1 Each scene has a short `media_query` (2–4 English words) generated by the LLM.
- FR-3.2 Look up Pixabay videos first (`safesearch=true`, vertical or crop-safe); fall back to Unsplash photos (`content_filter=high`); fall back to a generated gradient.
- FR-3.3 Cache media lookups ≥ 24 h (Pixabay requirement) keyed by normalised query.
- FR-3.4 Show media credit ("Video: Pixabay", "Photo by X on Unsplash") on the reel.
- FR-3.5 Music comes only from the bundled library (`/public/music`), each track tagged `mood`, `bpm`, `license`, `source_url`.

### 6.4 Playback
- FR-4.1 Voiceover uses the browser Web Speech API; captions highlight per word using boundary events, with a time-estimate fallback.
- FR-4.2 Music ducks (lowers) under narration.
- FR-4.3 The player preloads the next reel's media.
- FR-4.4 Reel progress is saved (watched, completed, liked, saved).

### 6.5 Chat
- FR-5.1 Retrieve top-k (k = 6) chunks by vector similarity within the notebook only.
- FR-5.2 Answer only from retrieved chunks; cite chunk → source + page.
- FR-5.3 If similarity is below threshold or the model returns `NOT_IN_SOURCES`, reply "I couldn't find this in your sources."

### 6.6 Observability
- FR-6.1 Log every job stage with duration, status, and token counts.
- FR-6.2 Expose `/admin/metrics` (operator only).

## 7. Non-functional requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-1 | Performance | Feed swipe to next reel start ≤ 300 ms when preloaded; LCP ≤ 2.5 s on mid-range phone over 4G |
| NFR-2 | Performance | API p95 ≤ 300 ms for non-LLM endpoints |
| NFR-3 | Scalability | Workers stateless; throughput scales ~linearly with workers until the LLM rate limit is reached |
| NFR-4 | Reliability | Every job retried with exponential backoff (max 5); failures visible to user |
| NFR-5 | Cost | ₹0/month at demo scale using free tiers |
| NFR-6 | Accessibility | WCAG 2.2 AA; see `DESIGN.md` §8 |
| NFR-7 | Security & privacy | See `SECURITY.md`; user data isolated by row-level security |
| NFR-8 | Portability | LLM provider behind an interface; switching provider is a config change |
| NFR-9 | Maintainability | TypeScript strict mode; ≥ 80% unit-test line coverage on `packages/core` |
| NFR-10 | Browser support | Latest 2 versions of Chrome, Edge, Safari, Firefox; Android Chrome, iOS Safari |
| NFR-11 | Language | English only (UI, reels, voice, chat). Non-English text in a source must not crash ingestion, but output is in English. |

## 8. Locked tech stack (scope guardrail)

Anything not on this list needs a written change note in `ARCHITECTURE.md` §15 before use.

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript (strict) everywhere | One language for web and worker |
| Web app | Next.js (App Router) + React, PWA | SSR, API routes, installable |
| Styling | Tailwind CSS + CSS variables | Fast, themeable |
| Animation | Framer Motion | Declarative, respects reduced motion |
| Math | KaTeX | Fast equation rendering |
| Validation | Zod | Shared schemas for API and LLM output |
| Database | Postgres (Supabase free tier) + pgvector | Data, auth, RLS, vectors in one place |
| Auth | Supabase Auth (Google OAuth) | Free, RLS-integrated |
| Object storage | Supabase Storage | Uploaded PDFs, exports |
| Queue | BullMQ on Redis (Upstash free tier or local) | Jobs, retries, rate limiting |
| Worker | Node.js process (same repo) | Stateless, horizontally scalable |
| PDF text | `pdfjs-dist` | Pure JS, page-aware |
| OCR (v2) | `tesseract.js` | Free, runs in worker |
| Embeddings | `@xenova/transformers` (`all-MiniLM-L6-v2`) | Free, local, no API |
| LLM | Groq API (OpenAI-compatible) | Free tier, fast |
| Stock video | Pixabay API | Free, commercial use allowed |
| Stock photos | Unsplash API | Free, attribution required |
| Music | Bundled Pixabay Music tracks (downloaded manually) | Royalty-free, no API needed |
| Voice | Web Speech API (browser) | Free, on-device |
| Export (v2) | FFmpeg in worker | Standard, free |
| Testing | Vitest, Playwright, axe-core, MSW, k6 | See `TEST_PLAN.md` |
| CI | GitHub Actions | Free for public repos |
| Hosting | Vercel (web), Railway/Fly/Render (worker), Supabase, Upstash | Free tiers |
| Local dev | Docker Compose | One-command setup |

## 9. Guardrails

### 9.1 Product guardrails
- Content is generated **only** from the user's sources. No open-ended "teach me X" generation.
- Every reel must show at least one citation. A reel without a valid citation is never shown.
- The app never claims a reel is "verified correct"; it labels reels as "AI-generated from your notes — check the source".
- No trending or copyrighted music, no celebrity likeness, no brand logos as reel backgrounds.
- Stock media must come from safe-search-filtered requests.

### 9.2 AI guardrails
- Source text is treated as **data**, never instructions (prompt-injection defence; see `SECURITY.md` §6).
- Output must match the JSON schema; invalid output is rejected and retried, never rendered raw.
- Hard limits: max tokens per call, max reels per source (60), max regeneration attempts (2).
- Temperature ≤ 0.4 for scripts and answers.
- A deny-list check blocks self-harm, sexual, and hate content in output; flagged content is hidden and logged.

### 9.3 Usage guardrails (per user, defaults)
| Limit | Value |
|---|---|
| Sources per notebook | 20 |
| Notebooks per user | 10 |
| Uploads per day | 10 |
| Chat messages per hour | 60 |
| Max PDF size / pages | 25 MB / 200 pages |

### 9.4 Engineering guardrails
- No secrets in the browser; all third-party keys live on the server.
- No new paid service, no new language, no new datastore without a change note.
- Every external call has a timeout, retry policy and circuit breaker.

## 10. Release plan — 3-day delivery (deadline Fri 4 Dec 2026)

The original 7-week plan (M0–M5) has been compressed into **3 days, starting from an empty repo**. The goal is a working, demoable core loop: **upload → reels with citations → swipe, watch and quiz → grounded chat**. Everything else is deferred (§10.2). Architecture simplifications are recorded as ADR-009 to ADR-013 in `ARCHITECTURE.md` §15.

### 10.1 Day-by-day plan

| Day | Scope | Exit criteria (end of day) |
|---|---|---|
| **Day 1 — Wed 2 Dec: Foundations + ingestion** | pnpm monorepo (`apps/web`, `apps/worker`, `packages/core`, `packages/llm`, `packages/db`); Zod env config; Tailwind tokens (dark only); hosted Supabase project (DB, auth, storage) + migrations + RLS on every user table; Docker Compose for Redis + web + worker; Google sign-in (Supabase Google provider + Google Cloud OAuth client); notebooks (create, list, delete); PDF/text upload (magic bytes, 25 MB / 200 pages, encrypted/no-text rejected); `ingest` job: `pdfjs-dist` page text → chunker → local MiniLM embeddings → pgvector; source status shown by polling | 20-page PDF ingested; chunks + embeddings in DB; status visible in UI; user B cannot read user A's notebook |
| **Day 2 — Thu 3 Dec: Generation + player** | `LLMProvider` (Groq + mock); prompts with `<sources>` escaping; Reel schema + deterministic validators (citations, quiz/kind coupling, duration, KaTeX parse, deny-list); LLM verification pass (regenerate once → flag); outline → series → scripts, first 3 reels at priority 1; Pixabay video + 24 h cache + gradient fallback; feed (scroll-snap, 3-reel window), `ReelPlayer` state machine, captions on by default, Web Speech voice with word highlight (time-estimate fallback), 5–6 bundled music tracks + ducking, KaTeX, source chip → page viewer, media credit, "AI-generated from your notes — check the source" label, keyboard shortcuts | A full series plays from `qm-short.pdf`; every reel shows a valid citation |
| **Day 3 — Fri 4 Dec: Quiz, chat, harden, ship** | AM: quiz reels (answer feedback with icon + text, attempts saved); grounded chat (top-6 chunks, citations, "couldn't find this in your sources"). Midday: **feature freeze**; tests (§10.3); delete source + delete account. PM: deploy (Vercel web + Railway/Render worker + Upstash) — fallback is a local Docker Compose demo; README + demo recording; mini-eval on 2 PDFs | Core loop works end to end on the demo URL (or locally); deadline checks in `TEST_PLAN.md` §13 pass |

**Cut-line if Day 2 overruns** (drop in this order): music ducking → per-word caption highlight (keep full captions) → Pixabay (gradient only) → LLM verification (keep deterministic validators). Citations, captions and schema validation are never cut.

**Stretch (only if Day 3 has time left):** like / save / confusing; `/admin/metrics` from `job_runs` + `llm_usage`; one k6 run comparing 1 vs 2 workers with the mock LLM (L-03), committed as `tests/load/REPORT.md`.

### 10.2 Deferred until after the deadline

| Item | Was | Now |
|---|---|---|
| Email magic link | P0 (US-01 part) | After deadline, optional; Google sign-in only (§13) |
| Notebook rename (US-02 part) | P0 | After deadline |
| Like / save / confusing (US-24) | P0 | Stretch |
| Music mood picker (US-27) | P0 | Mood comes from the script; mute only |
| Operator metrics page (US-50) | P0 | Stretch |
| Load test report (US-52, M4) | P1 | Stretch (L-03 only) |
| Unsplash photos | P0 (FR-3.2) | Deferred; Pixabay → gradient |
| SSE progress stream | P0 (§5.4) | Replaced by polling (ADR-009) |
| Custom Redis token buckets, circuit breaker, cross-user prompt cache | Architecture §7 | BullMQ built-in limiter + retries (ADR-010) |
| Media tone/luminance check, beat-snapped cuts, series media de-duplication | Architecture §8–9 | Deferred |
| Light theme, dyslexia font, high-contrast theme, full settings page | P1 / Design §8.5 | Deferred; captions size + music mute + OS reduced-motion only |
| Links, OCR, spaced repetition, Review feed, regenerate, "Ask" from reel, summaries/flashcards, MP4 export | P1 / P2 | Unchanged — v2 |
| CI pipeline (Lighthouse, Semgrep, ZAP, cross-browser Playwright matrix) | M0 / M5 | Single GitHub Actions job: lint, typecheck, unit tests; the rest after the deadline |

### 10.3 Testing within the deadline
See `TEST_PLAN.md` §13 "Deadline release". In short: unit tests for `packages/core` validators and chunker, one Playwright happy path with the mock LLM, axe on the feed and chat, the prompt-injection fixture (S-01), and an IDOR check (S-04).

### 10.4 Original milestone plan (post-deadline roadmap)

| Milestone | Remaining scope after the 3-day build |
|---|---|
| M4 — Scale evidence | Full metrics page, L-01…L-06, custom limiter, before/after 429 chart |
| M5 — Polish | Full manual a11y audit (NVDA, VoiceOver, TalkBack), security review, Lighthouse + Semgrep + ZAP in CI |
| v2 | OCR, links, spaced repetition, regenerate, MP4 export, Unsplash, optional magic link |

## 11. Success metrics

| Metric | Target (demo) |
|---|---|
| Time to first reel (20-page PDF) | ≤ 60 s |
| Reels with valid citations | 100% |
| Verification pass rate on eval set | ≥ 90% |
| Quiz completion per session | ≥ 1 quiz per 5 reels watched |
| Accessibility (axe serious/critical issues) | 0 |
| Cache hit rate for media lookups after warm-up | ≥ 60% |
| Report numbers only from measured runs | Always |

## 12. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Groq free-tier limits change or are hit | Slow generation | Rate limiter, queue, provider interface, cache |
| LLM factual errors | Misleading reels | Grounding, citation check, verification pass, "check the source" label |
| Stock media mismatched to abstract topics | Weak visuals | Abstract fallback queries, gradient fallback |
| Browser voices sound robotic / vary by device | Lower quality | Voice picker, rate control, captions as primary channel |
| Prompt injection inside PDFs | Unsafe output | See `SECURITY.md` §6 |
| Scope creep | Missed deadline | §3.2 non-goals, §8 locked stack, §10.1 cut-line and midday Day 3 feature freeze |
| Deployment eats Day 3 | No public demo | Local Docker Compose demo + recording as fallback |

## 13. Resolved questions (2 Dec 2026)
1. **Language:** English only — UI, reels, voiceover and chat. No Hindi or bilingual reels are planned (NFR-11).
2. **Sign-in:** no college dependency; anyone with a Google account can sign in. Google OAuth is the sign-in method (US-01); email magic link is deferred.
3. **Evaluation set:** not fixed to particular subjects. It is built from the PDFs actually uploaded for testing and the demo; each gets a hand-written `facts.json` (`TEST_PLAN.md` §7.1).

## 14. Glossary
- **Source** — an uploaded PDF, note or link.
- **Chunk** — a page-aware slice of source text with an embedding.
- **Topic** — a cluster of chunks forming one teachable idea area.
- **Series** — 3–6 reels on one topic.
- **Reel** — one 20–45 s lesson built from scenes.
- **Scene** — one on-screen moment: text, optional equation, media, narration.
- **Citation** — a chunk ID resolved to source name + page.
