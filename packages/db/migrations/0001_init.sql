-- ReelLM core schema (ARCHITECTURE §6.3) with row-level security (SECURITY §5.2).
-- Deadline deltas: sources.status gains 'uploading'; source_pages (citation viewer); audit_log (SECURITY §11).

create extension if not exists vector;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Notebooks
-- ---------------------------------------------------------------------------
create table notebooks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  style text not null default 'dark' check (style in ('dark','light')),
  created_at timestamptz not null default now()
);
create index notebooks_user_idx on notebooks (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Sources
-- ---------------------------------------------------------------------------
create table sources (
  id uuid primary key default gen_random_uuid(),
  notebook_id uuid not null references notebooks on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('pdf','text','link')),
  name text not null check (char_length(name) between 1 and 120),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  size_bytes int,
  page_count int,
  status text not null default 'uploading'
    check (status in ('uploading','queued','reading','planning','generating','ready','failed')),
  error text,
  storage_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (notebook_id, sha256)
);
create index sources_notebook_idx on sources (notebook_id, created_at);
create index sources_user_created_idx on sources (user_id, created_at);

-- Page text for the citation viewer (GET /sources/:id/pages/:n).
create table source_pages (
  source_id uuid not null references sources on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  page int not null check (page >= 1),
  text text not null,
  primary key (source_id, page)
);

-- ---------------------------------------------------------------------------
-- Chunks + embeddings
-- ---------------------------------------------------------------------------
create table chunks (
  id text primary key,                     -- deterministic: c_ + sha256(source_id|page|offset)
  source_id uuid not null references sources on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  page_start int not null,
  page_end int not null,
  token_estimate int not null,
  text text not null,
  content_hash text not null,
  embedding vector(384) not null,
  check (page_end >= page_start)
);
create index chunks_source_idx on chunks (source_id, page_start);
create index chunks_content_hash_idx on chunks (content_hash);
create index chunks_embedding_idx on chunks using hnsw (embedding vector_cosine_ops);

-- ---------------------------------------------------------------------------
-- Topics, reels, activity
-- ---------------------------------------------------------------------------
create table topics (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references sources on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  title text not null,
  position int not null,
  chunk_ids text[] not null,
  unique (source_id, position)
);

create table reels (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references topics on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  position int not null,
  kind text not null check (kind in ('concept','quiz','recap')),
  script jsonb not null,
  media jsonb,
  status text not null default 'draft'
    check (status in ('draft','verified','ready','flagged')),
  prompt_version text not null,
  model text not null,
  created_at timestamptz not null default now(),
  unique (topic_id, position)
);
create index reels_user_status_idx on reels (user_id, status);

create table reel_events (
  id bigserial primary key,
  user_id uuid not null references auth.users on delete cascade,
  reel_id uuid not null references reels on delete cascade,
  kind text not null check (kind in ('view','complete','like','save','confusing')),
  created_at timestamptz not null default now()
);
create index reel_events_reel_idx on reel_events (user_id, reel_id);

create table quiz_attempts (
  id bigserial primary key,
  user_id uuid not null references auth.users on delete cascade,
  reel_id uuid not null references reels on delete cascade,
  chosen_index int not null check (chosen_index between 0 and 3),
  correct boolean not null,
  created_at timestamptz not null default now()
);

create table review_schedule (
  user_id uuid not null references auth.users on delete cascade,
  reel_id uuid not null references reels on delete cascade,
  ease real not null default 2.5,
  interval_days int not null default 1,
  due_at timestamptz not null,
  primary key (user_id, reel_id)
);

-- ---------------------------------------------------------------------------
-- Server-only tables (no client policies)
-- ---------------------------------------------------------------------------
create table media_cache (
  query_key text primary key,
  result jsonb not null,
  expires_at timestamptz not null
);

create table llm_usage (
  id bigserial primary key,
  user_id uuid,
  job_id text,
  stage text not null,
  model text not null,
  prompt_tokens int not null,
  completion_tokens int not null,
  latency_ms int not null,
  cache_hit boolean not null default false,
  created_at timestamptz not null default now()
);

create table job_runs (
  id bigserial primary key,
  job_id text not null,
  queue text not null,
  stage text,
  source_id uuid,
  status text not null,
  attempt int not null,
  duration_ms int,
  error_code text,
  created_at timestamptz not null default now()
);
create index job_runs_created_idx on job_runs (created_at desc);

create table audit_log (
  id bigserial primary key,
  actor_hash text not null,           -- sha256(user_id + LOG_SALT); never raw IDs or emails
  action text not null,               -- 'source.delete' | 'notebook.delete' | 'account.delete' | 'admin.metrics'
  target_id text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at trigger for sources
-- ---------------------------------------------------------------------------
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger sources_updated_at before update on sources
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table notebooks        enable row level security;
alter table sources          enable row level security;
alter table source_pages     enable row level security;
alter table chunks           enable row level security;
alter table topics           enable row level security;
alter table reels            enable row level security;
alter table reel_events      enable row level security;
alter table quiz_attempts    enable row level security;
alter table review_schedule  enable row level security;
alter table media_cache      enable row level security;
alter table llm_usage        enable row level security;
alter table job_runs         enable row level security;
alter table audit_log        enable row level security;

create policy "own rows" on notebooks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- A source may only be attached to a notebook the same user owns.
create policy "own rows" on sources for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from notebooks n where n.id = notebook_id and n.user_id = auth.uid())
  );

-- Derived data is written by the worker (service role). Users may read and delete their own.
create policy "read own" on source_pages for select to authenticated using (user_id = auth.uid());
create policy "read own" on chunks       for select to authenticated using (user_id = auth.uid());
create policy "read own" on topics       for select to authenticated using (user_id = auth.uid());
create policy "read own" on reels        for select to authenticated using (user_id = auth.uid());

create policy "own rows" on reel_events for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from reels r where r.id = reel_id and r.user_id = auth.uid()));
create policy "own rows" on quiz_attempts for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from reels r where r.id = reel_id and r.user_id = auth.uid()));
create policy "own rows" on review_schedule for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from reels r where r.id = reel_id and r.user_id = auth.uid()));

-- media_cache, llm_usage, job_runs, audit_log: RLS on, no policies → no client access.

-- Belt and braces: anonymous role gets nothing on app tables.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
