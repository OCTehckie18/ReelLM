/**
 * Mini-eval (TEST_PLAN §13.0): run against one uploaded source after its reels are generated.
 *
 *   pnpm eval <sourceId>
 *
 * Checks automatically:
 *   - citation validity: every scene and quiz cites a chunk that exists in this source (target 100%)
 *   - how many reels were flagged (hidden) and why that matters
 * And writes a groundedness spot-check sheet: 10 random scenes next to the text they cite,
 * for a person to mark supported / not supported. Report: tests/eval/reports/<date>-<source>.md
 *
 * Uses the service-role key from .env.local; the report contains your source text, and
 * tests/eval/reports/ is git-ignored.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv, workerEnvSchema } from "@reellm/config";
import { PROMPT_VERSION, Reel } from "@reellm/core";
import { createServiceClient } from "./supabase";

const sourceId = process.argv[2];
if (!sourceId || !/^[0-9a-f-]{36}$/i.test(sourceId)) {
  console.error("Usage: pnpm eval <sourceId>   (the source's UUID, from the URL or the sources table)");
  process.exit(2);
}

const env = parseEnv(workerEnvSchema);
const db = createServiceClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const { data: source, error: sErr } = await db.from("sources").select("id, name, status, page_count").eq("id", sourceId).maybeSingle();
if (sErr || !source) {
  console.error("Source not found.");
  process.exit(1);
}
const { data: chunks, error: cErr } = await db.from("chunks").select("id, page_start, text").eq("source_id", sourceId);
if (cErr) throw cErr;
const { data: reels, error: rErr } = await db
  .from("reels")
  .select("id, kind, status, script, prompt_version, model")
  .eq("source_id", sourceId)
  .order("sort_key");
if (rErr) throw rErr;

const chunkById = new Map((chunks ?? []).map((c) => [c.id as string, c as { id: string; page_start: number; text: string }]));
let citations = 0;
let valid = 0;
const scenes: { reel: string; narration: string; cites: string[] }[] = [];
const counts = { ready: 0, flagged: 0, other: 0 };

for (const r of reels ?? []) {
  if (r.status === "ready") counts.ready++;
  else if (r.status === "flagged") counts.flagged++;
  else counts.other++;
  if (r.status !== "ready") continue;
  const parsed = Reel.safeParse(r.script);
  if (!parsed.success) continue;
  const reel = parsed.data;
  for (const s of reel.scenes) {
    citations += s.citations.length;
    valid += s.citations.filter((id) => chunkById.has(id)).length;
    scenes.push({ reel: reel.title, narration: s.narration, cites: s.citations });
  }
  if (reel.quiz) {
    citations += reel.quiz.citations.length;
    valid += reel.quiz.citations.filter((id) => chunkById.has(id)).length;
  }
}

// Deterministic sample so re-running gives the same sheet.
const sample = scenes
  .map((s, i) => ({ s, k: (i * 2654435761) % 4294967296 }))
  .sort((a, b) => a.k - b.k)
  .slice(0, 10)
  .map((x) => x.s);

const pct = citations === 0 ? 0 : (valid / citations) * 100;
const lines = [
  `# Mini-eval: ${source.name}`,
  "",
  `- Date: ${new Date().toISOString().slice(0, 10)}`,
  `- Prompt version: ${PROMPT_VERSION}; models: ${[...new Set((reels ?? []).map((r) => r.model))].join(", ") || "n/a"}`,
  `- Source status: ${source.status}; pages: ${source.page_count ?? "?"}; chunks: ${chunkById.size}`,
  `- Reels: ${counts.ready} ready, ${counts.flagged} flagged (hidden), ${counts.other} other`,
  `- **Citation validity: ${valid}/${citations} (${pct.toFixed(1)}%)** — target 100%`,
  "",
  "## Groundedness spot check (10 scenes)",
  "",
  "Mark each: supported = every claim in the narration is in the cited text. Trap facts = 0 expected.",
  "",
  ...sample.flatMap((s, i) => [
    `### ${i + 1}. ${s.reel}`,
    "",
    `**Narration:** ${s.narration}`,
    "",
    ...s.cites.map((id) => {
      const c = chunkById.get(id);
      return c ? `> p. ${c.page_start} (${id}): ${c.text.slice(0, 600)}${c.text.length > 600 ? "…" : ""}` : `> ${id}: MISSING`;
    }),
    "",
    "- [ ] supported   - [ ] not supported   Notes:",
    "",
  ]),
];

const dir = join(process.cwd(), "../../tests/eval/reports");
mkdirSync(dir, { recursive: true });
const file = join(dir, `${new Date().toISOString().slice(0, 10)}-${sourceId.slice(0, 8)}.md`);
writeFileSync(file, lines.join("\n"));
console.log(`Reels: ${counts.ready} ready, ${counts.flagged} flagged. Citation validity ${valid}/${citations} (${pct.toFixed(1)}%).`);
console.log(`Spot-check sheet: ${file}`);
process.exit(valid === citations ? 0 : 1);
