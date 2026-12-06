-- Day 3: retrieval for grounded chat (FR-5.1).
--
-- Exact nearest-neighbour search over one notebook's chunks. The candidate set is
-- materialised first so Postgres cannot use the global HNSW index here: that index returns the
-- nearest chunks across ALL users and filters afterwards, which can leave a user with too few
-- (or zero) results. A notebook holds at most a few thousand chunks, so an exact scan is cheap.
--
-- Called only by the worker (service role). Ownership is enforced by the p_user filter, and
-- the function is not executable by anon/authenticated, so RLS is never bypassed from the browser.
create or replace function match_chunks(
  p_user uuid,
  p_notebook uuid,
  p_embedding vector(384),
  p_k int default 6
)
returns table (id text, source_id uuid, page_start int, page_end int, text text, similarity double precision)
language sql
stable
set search_path = public, extensions
as $$
  with candidates as materialized (
    select c.id, c.source_id, c.page_start, c.page_end, c.text, c.embedding
    from chunks c
    join sources s on s.id = c.source_id
    where c.user_id = p_user
      and s.user_id = p_user
      and s.notebook_id = p_notebook
  )
  select id, source_id, page_start, page_end, text, 1 - (embedding <=> p_embedding) as similarity
  from candidates
  order by embedding <=> p_embedding
  limit least(greatest(p_k, 1), 20);
$$;

revoke all on function match_chunks(uuid, uuid, vector, int) from public;
revoke all on function match_chunks(uuid, uuid, vector, int) from anon, authenticated;
grant execute on function match_chunks(uuid, uuid, vector, int) to service_role;
