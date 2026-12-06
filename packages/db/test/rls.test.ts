/**
 * Migration + RLS integration test (I-13 at the database layer).
 * Needs a throwaway pgvector database: TEST_DATABASE_URL=postgres://postgres:postgres@localhost:54329/postgres
 * Skipped when TEST_DATABASE_URL is not set. Never point this at Supabase.
 */
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../src/migrate";

const url = process.env.TEST_DATABASE_URL;
const here = dirname(fileURLToPath(import.meta.url));

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const HASH = "a".repeat(64);

describe.skipIf(!url)("migrations + row-level security", () => {
  let sql: postgres.Sql;

  /** Run fn as an authenticated Supabase user inside a rolled-back transaction. */
  async function asUser<T>(userId: string, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    let out: T | undefined;
    await sql
      .begin(async (tx) => {
        await tx`select set_config('request.jwt.claim.sub', ${userId}, true)`;
        await tx`set local role authenticated`;
        out = await fn(tx);
        throw new Error("__rollback__");
      })
      .catch((e: unknown) => {
        if (!(e instanceof Error) || e.message !== "__rollback__") throw e;
      });
    return out as T;
  }

  beforeAll(async () => {
    sql = postgres(url!, { max: 1, onnotice: () => {} });
    await sql.unsafe(`
      drop schema if exists public cascade; create schema public;
      drop schema if exists auth cascade; drop schema if exists storage cascade;
      drop role if exists anon; drop role if exists authenticated; drop role if exists service_role;
    `);
    await sql.unsafe(await readFile(join(here, "supabase-shim.sql"), "utf8"));
    const applied = await migrate(url!, () => {});
    expect(applied).toEqual(["0001_init.sql", "0002_storage.sql", "0003_reels.sql", "0004_chat.sql"]);

    await sql`insert into auth.users (id) values (${A}), (${B})`;
    const [nb] = await sql`insert into notebooks (user_id, title) values (${A}, 'A physics') returning id`;
    const [src] = await sql`
      insert into sources (notebook_id, user_id, kind, name, sha256)
      values (${nb!.id}, ${A}, 'pdf', 'qm.pdf', ${HASH}) returning id`;
    const vec = "[" + Array(384).fill(0.01).join(",") + "]";
    await sql`
      insert into chunks (id, source_id, user_id, page_start, page_end, token_estimate, text, content_hash, embedding)
      values ('c_1', ${src!.id}, ${A}, 1, 1, 10, 'text', 'h', ${vec}::vector)`;
  });

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
  });

  it("is idempotent: a second run applies nothing", async () => {
    expect(await migrate(url!, () => {})).toEqual([]);
  });

  it("owner sees their notebook, source and chunk", async () => {
    const rows = await asUser(A, async (tx) => ({
      notebooks: await tx`select id from notebooks`,
      sources: await tx`select id from sources`,
      chunks: await tx`select id from chunks`,
    }));
    expect(rows.notebooks).toHaveLength(1);
    expect(rows.sources).toHaveLength(1);
    expect(rows.chunks).toHaveLength(1);
  });

  it("another user sees nothing and cannot modify A's rows", async () => {
    const rows = await asUser(B, async (tx) => ({
      notebooks: await tx`select id from notebooks`,
      sources: await tx`select id from sources`,
      chunks: await tx`select id from chunks`,
      updated: await tx`update notebooks set title = 'pwned' returning id`,
      deleted: await tx`delete from sources returning id`,
    }));
    expect(rows.notebooks).toHaveLength(0);
    expect(rows.sources).toHaveLength(0);
    expect(rows.chunks).toHaveLength(0);
    expect(rows.updated).toHaveLength(0);
    expect(rows.deleted).toHaveLength(0);
  });

  it("a user cannot attach a source to someone else's notebook", async () => {
    const [nb] = await sql`select id from notebooks where user_id = ${A}`;
    await expect(
      asUser(B, (tx) => tx`
        insert into sources (notebook_id, user_id, kind, name, sha256)
        values (${nb!.id}, ${B}, 'pdf', 'x.pdf', ${"b".repeat(64)})`),
    ).rejects.toThrow(/row-level security/);
  });

  it("a user cannot insert rows claiming another user's id", async () => {
    await expect(
      asUser(B, (tx) => tx`insert into notebooks (user_id, title) values (${A}, 'spoof')`),
    ).rejects.toThrow(/row-level security/);
  });

  it("users cannot write derived tables or read server-only tables", async () => {
    await expect(
      asUser(A, (tx) => tx`insert into topics (source_id, user_id, title, position, chunk_ids)
        select id, ${A}, 't', 0, '{}' from sources limit 1`),
    ).rejects.toThrow(/row-level security/);
    const rows = await asUser(A, async (tx) => ({
      jobRuns: await tx`select * from job_runs`,
      usage: await tx`select * from llm_usage`,
    }));
    expect(rows.jobRuns).toHaveLength(0);
    expect(rows.usage).toHaveLength(0);
  });

  it("storage policies restrict users to their own prefix", async () => {
    await asUser(A, async (tx) => {
      await tx`insert into storage.objects (bucket_id, name) values ('sources', ${`users/${A}/f.pdf`})`;
    });
    await expect(
      asUser(A, (tx) => tx`insert into storage.objects (bucket_id, name) values ('sources', ${`users/${B}/f.pdf`})`),
    ).rejects.toThrow(/row-level security/);
  });

  it("match_chunks returns only the given user's chunks in that notebook, and browsers cannot call it", async () => {
    const vec = "[" + Array(384).fill(0.01).join(",") + "]";
    const [nb] = await sql`select id from notebooks where user_id = ${A}`;
    const mine = await sql`select id, similarity from match_chunks(${A}::uuid, ${nb!.id}::uuid, ${vec}::vector, 6)`;
    expect(mine.map((r) => r.id)).toEqual(["c_1"]);
    expect(mine[0]!.similarity).toBeCloseTo(1, 5);
    // B passing A's notebook id gets nothing.
    expect(await sql`select id from match_chunks(${B}::uuid, ${nb!.id}::uuid, ${vec}::vector, 6)`).toHaveLength(0);
    await expect(
      asUser(A, (tx) => tx`select * from match_chunks(${A}::uuid, ${nb!.id}::uuid, ${vec}::vector, 6)`),
    ).rejects.toThrow(/permission denied/);
  });

  it("deleting a source cascades to pages and chunks", async () => {
    const counts = await asUser(A, async (tx) => {
      await tx`delete from sources`;
      return tx`select count(*)::int as n from chunks`;
    });
    expect(counts[0]!.n).toBe(0);
  });
});
