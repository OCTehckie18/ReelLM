-- Day 2: generation pipeline support.

-- Reading order of chunks within a source (outline needs it; IDs are hashes).
alter table chunks add column if not exists ord int not null default 0;
create index if not exists chunks_source_ord_idx on chunks (source_id, ord);

-- How many reels the series for a topic should produce; the source is 'ready' when all have settled.
alter table topics add column if not exists planned_reels int not null default 0;

-- Denormalised for a single indexed feed query.
alter table reels add column if not exists notebook_id uuid references notebooks on delete cascade;
alter table reels add column if not exists source_id uuid references sources on delete cascade;
-- "<source created_at>|<topic pos>|<reel pos>" — orders the feed and serves as the page cursor.
alter table reels add column if not exists sort_key text;
create index if not exists reels_feed_idx on reels (notebook_id, status, sort_key);
create index if not exists reels_source_idx on reels (source_id, status);

create index if not exists quiz_attempts_user_reel_idx on quiz_attempts (user_id, reel_id, created_at desc);
