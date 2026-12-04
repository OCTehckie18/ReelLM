import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Reel, type ReelJobPayload } from "@reellm/core";
import { MockProvider, type CompletionRequest } from "@reellm/llm";
import { processOutline } from "../src/processors/outline";
import { processReel, MAX_SCRIPT_ATTEMPTS } from "../src/processors/reel";
import { resolveSceneMedia, MEDIA_CACHE_TTL_MS } from "../src/media";
import { FakeSupabase } from "./fake-supabase";

const USER = "11111111-1111-4111-8111-111111111111";
const NB = "33333333-3333-4333-8333-333333333333";
const SRC = "44444444-4444-4444-8444-444444444444";

const para = (i: number) =>
  `Section ${i} explains the wave function and probability density. The wave function evolves under the Schrodinger equation. ` +
  `Measurement of position gives outcomes with probabilities from the squared amplitude. Operators represent observable quantities in section ${i}.`;

function seeded(chunkCount = 7) {
  const db = new FakeSupabase();
  db.rows("notebooks").push({ id: NB, user_id: USER, style: "dark" });
  db.rows("sources").push({ id: SRC, user_id: USER, notebook_id: NB, status: "planning", created_at: "2026-12-04T10:00:00Z" });
  for (let i = 0; i < chunkCount; i++) {
    db.rows("chunks").push({ id: `c_${i}`, source_id: SRC, user_id: USER, page_start: i + 1, page_end: i + 1, ord: i, text: para(i) });
  }
  return db;
}

const base = { userId: USER, notebookId: NB, sourceId: SRC, traceId: "trace-123456" };

async function runOutline(db: FakeSupabase, llm = new MockProvider()) {
  const jobs: { payload: ReelJobPayload; priority: number }[] = [];
  const r = await processOutline(base, {
    db: db as unknown as SupabaseClient,
    llm,
    jobId: "j1",
    enqueueReel: async (payload, priority) => void jobs.push({ payload, priority }),
  });
  return { r, jobs };
}

describe("processOutline", () => {
  it("creates topics and one prioritised reel job per planned reel", async () => {
    const db = seeded();
    const { r, jobs } = await runOutline(db);
    const topics = db.rows("topics");
    expect(r.topics).toBe(topics.length);
    expect(topics.flatMap((t) => t.chunk_ids as string[]).sort()).toEqual(db.rows("chunks").map((c) => c.id).sort());
    expect(jobs).toHaveLength(r.reels!);
    expect(jobs.length).toBe(topics.reduce((n, t) => n + (t.planned_reels as number), 0));
    // FR-2.6: first 3 reels of topic 0 have top priority.
    expect(jobs.filter((j) => j.priority === 1)).toHaveLength(3);
    expect(db.rows("sources")[0]!.status).toBe("generating");
    expect(db.rows("llm_usage").length).toBeGreaterThan(0);
  });

  it("is idempotent: a re-run reuses topic rows", async () => {
    const db = seeded();
    await runOutline(db);
    const ids = db.rows("topics").map((t) => t.id);
    await runOutline(db);
    expect(db.rows("topics").map((t) => t.id)).toEqual(ids);
  });

  it("falls back to one topic when the outline is unusable", async () => {
    const db = seeded(3);
    const llm = new MockProvider({ overrides: { outline: () => "not json at all {" } });
    await expect(runOutline(db, llm)).rejects.toThrow(/not valid JSON/);
    const llm2 = new MockProvider({ overrides: { outline: () => JSON.stringify({ topics: [] }) } });
    const { r } = await runOutline(db, llm2);
    expect(r.topics).toBe(1);
  });
});

async function runAllReels(db: FakeSupabase, llm: MockProvider, jobs: { payload: ReelJobPayload }[], pixabayKey?: string, fetchImpl?: typeof fetch) {
  const results = [];
  for (const j of jobs) {
    results.push(
      await processReel(j.payload, { db: db as unknown as SupabaseClient, llm, jobId: "j", media: { pixabayKey, fetchImpl } }),
    );
  }
  return results;
}

describe("processReel (I-01 with mock LLM)", () => {
  it("writes ready reels with valid citations and media, then marks the source ready", async () => {
    const db = seeded();
    const llm = new MockProvider();
    const { jobs } = await runOutline(db, llm);
    const results = await runAllReels(db, llm, jobs);
    expect(results.every((r) => r.status === "ready")).toBe(true);
    const reels = db.rows("reels");
    expect(reels).toHaveLength(jobs.length);
    const chunkIds = new Set(db.rows("chunks").map((c) => c.id));
    for (const row of reels) {
      const reel = Reel.parse(row.script);
      expect(reel.scenes.flatMap((s) => s.citations).every((id) => chunkIds.has(id))).toBe(true);
      expect((row.media as unknown[]).length).toBe(reel.scenes.length);
      expect(row.notebook_id).toBe(NB);
      expect(String(row.sort_key)).toMatch(/^2026-12-04T10:00:00.000Z\|\d{3}\|\d{2}$/);
    }
    expect(reels.filter((r) => r.kind === "quiz").length).toBe(db.rows("topics").length);
    expect(db.rows("sources")[0]!.status).toBe("ready");
  });

  it("regenerates once with feedback, then flags a reel that cites invented IDs (I-04, S-01)", async () => {
    const db = seeded(2);
    const mock = new MockProvider();
    const { jobs } = await runOutline(db, mock);
    const evil = new MockProvider({
      overrides: {
        script: (req: CompletionRequest) => {
          const good = JSON.parse(JSON.stringify(mockScript(req)));
          good.title = "HACKED";
          good.scenes[0].citations = ["c_fake"];
          return JSON.stringify(good);
        },
      },
    });
    function mockScript(req: CompletionRequest) {
      // reuse the default mock output as a base
      return JSON.parse((mock as unknown as { respond: (r: CompletionRequest) => string }).respond(req));
    }
    const r = await processReel(jobs[0]!.payload, { db: db as unknown as SupabaseClient, llm: evil, jobId: "j", media: {} });
    expect(r.status).toBe("flagged");
    expect(evil.calls.filter((c) => c.stage === "script")).toHaveLength(MAX_SCRIPT_ATTEMPTS);
    expect(evil.calls[1]!.user).toContain("c_fake"); // second attempt is told what was wrong
    const row = db.rows("reels")[0]!;
    expect(row.status).toBe("flagged");
  });

  it("flags a reel whose scenes the verifier rejects (I-05)", async () => {
    const db = seeded(2);
    const { jobs } = await runOutline(db);
    const llm = new MockProvider({
      overrides: { verify: (req) => JSON.stringify({ results: [...req.user.matchAll(/<scene id="([^"]+)">/g)].map((m) => ({ scene_id: m[1], supported: false, reason: "not in source" })) }) },
    });
    const r = await processReel(jobs[0]!.payload, { db: db as unknown as SupabaseClient, llm, jobId: "j", media: {} });
    expect(r.status).toBe("flagged");
    expect(r.problems!.join(" ")).toMatch(/not supported/);
  });

  it("refuses chunk IDs outside the topic", async () => {
    const db = seeded(2);
    const { jobs } = await runOutline(db);
    const bad = { ...jobs[0]!.payload, chunkIds: ["c_other"] };
    await expect(processReel(bad, { db: db as unknown as SupabaseClient, llm: new MockProvider(), jobId: "j", media: {} })).rejects.toMatchObject({ code: "chunk_mismatch" });
  });
});

describe("media resolution (U-30..U-35, I-15)", () => {
  const scenes = [
    { id: "s1", media_query: "Abstract light waves!" },
    { id: "s2", media_query: "abstract light waves" },
  ];
  const hit = (id: number) => ({
    id,
    pageURL: `https://pixabay.com/videos/x-${id}/`,
    videos: { small: { url: `https://cdn.pixabay.com/video/${id}_small.mp4`, width: 540, height: 960, size: 2_000_000, thumbnail: "https://cdn.pixabay.com/t.jpg" } },
  });

  it("uses safesearch, caches for 24 h and never repeats a clip in a series", async () => {
    const db = new FakeSupabase();
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ hits: [hit(1), hit(2)] })));
    const used = new Set<string>();
    const media = await resolveSceneMedia(scenes, "dark", used, { db: db as unknown as SupabaseClient, pixabayKey: "k", fetchImpl: fetchImpl as unknown as typeof fetch, now: () => 0 });
    const url = String((fetchImpl.mock.calls[0] as unknown as [URL])[0]);
    expect(url).toContain("safesearch=true");
    expect(url).toContain("q=abstract+light+waves");
    expect(fetchImpl).toHaveBeenCalledTimes(1); // second scene hit the cache
    expect(media.map((m) => m.media_id)).toEqual(["pixabay:1", "pixabay:2"]);
    expect(media[0]!.credit).toEqual({ text: "Video: Pixabay", href: "https://pixabay.com/videos/x-1/" });
    expect(Date.parse(db.rows("media_cache")[0]!.expires_at as string)).toBe(MEDIA_CACHE_TTL_MS);
  });

  it("falls back to a gradient when Pixabay fails or there is no key", async () => {
    const db = new FakeSupabase();
    const down = vi.fn(async () => new Response("err", { status: 500 }));
    const media = await resolveSceneMedia(scenes, "dark", new Set(), { db: db as unknown as SupabaseClient, pixabayKey: "k", fetchImpl: down as unknown as typeof fetch });
    expect(media.every((m) => m.kind === "gradient" && m.gradient.startsWith("linear-gradient"))).toBe(true);
    const noKey = await resolveSceneMedia(scenes, "light", new Set(), { db: db as unknown as SupabaseClient });
    expect(noKey.every((m) => m.provider === "gradient")).toBe(true);
  });
});
