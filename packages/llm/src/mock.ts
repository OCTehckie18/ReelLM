import type { CompletionRequest, CompletionResult, LLMProvider } from "./provider";

/**
 * Deterministic offline provider for tests, CI and local dev without a key.
 * It reads the chunk IDs and text from the prompt and builds schema-valid output from them,
 * so the whole pipeline (outline → script → verify) runs end to end.
 */
export class MockProvider implements LLMProvider {
  readonly name = "mock";
  calls: CompletionRequest[] = [];

  constructor(private readonly opts: { latencyMs?: number; overrides?: Partial<Record<string, (req: CompletionRequest) => string>> } = {}) {}

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    this.calls.push(req);
    if (this.opts.latencyMs) await new Promise((r) => setTimeout(r, this.opts.latencyMs));
    const override = this.opts.overrides?.[req.stage];
    const text = override ? override(req) : this.respond(req);
    return {
      text,
      model: "mock-1",
      promptTokens: Math.ceil((req.system.length + req.user.length) / 4),
      completionTokens: Math.ceil(text.length / 4),
      latencyMs: this.opts.latencyMs ?? 0,
    };
  }

  private respond(req: CompletionRequest): string {
    switch (req.stage) {
      case "outline":
        return JSON.stringify(mockOutline(req.user));
      case "script":
        return JSON.stringify(mockScript(req.user));
      case "verify":
        return JSON.stringify(mockVerify(req.user));
      case "chat":
        return JSON.stringify(mockChat(req.user));
    }
  }
}

const STOP = new Set(["what", "which", "who", "when", "where", "why", "how", "does", "the", "and", "for", "are", "is", "a", "an", "of", "to", "in", "my", "do", "about", "tell", "me", "explain"]);

/** Answer from the chunk sharing the most question words; NOT_IN_SOURCES when nothing overlaps. */
function mockChat(user: string) {
  const question = unescape(/<question>([\s\S]*?)<\/question>/.exec(user)?.[1] ?? "");
  const terms = question
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2 && !STOP.has(w));
  let best: { id: string; text: string; score: number } | null = null;
  for (const c of parseChunks(user)) {
    const lower = c.text.toLowerCase();
    const score = terms.filter((t) => lower.includes(t)).length;
    if (score > 0 && (!best || score > best.score)) best = { ...c, score };
  }
  if (!best) return { answer: "NOT_IN_SOURCES", citations: [] };
  const s = sentences(best.text)[0] ?? words(best.text, 30);
  return { answer: `Your notes say: ${words(s, 40)}`, citations: [best.id] };
}

interface ParsedChunk {
  id: string;
  text: string;
}

function unescape(s: string): string {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

export function parseChunks(prompt: string): ParsedChunk[] {
  const out: ParsedChunk[] = [];
  const re = /<chunk id="([^"]+)"[^>]*>\n?([\s\S]*?)\n?<\/chunk>/g;
  for (let m = re.exec(prompt); m; m = re.exec(prompt)) out.push({ id: m[1]!, text: unescape(m[2]!) });
  return out;
}

function words(text: string, n: number): string {
  return text.split(/\s+/).filter(Boolean).slice(0, n).join(" ");
}

function sentences(text: string): string[] {
  return (text.match(/[^.!?]+[.!?]+/g) ?? [text]).map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= 4);
}

function titleCase(s: string): string {
  return s.replace(/[^\p{L}\p{N}\s-]/gu, "").trim();
}

function mockOutline(user: string) {
  const chunks = parseChunks(user);
  const topics: { title: string; chunk_ids: string[] }[] = [];
  for (let i = 0; i < chunks.length; i += 3) {
    const group = chunks.slice(i, i + 3);
    topics.push({ title: titleCase(words(group[0]!.text, 5)) || `Topic ${topics.length + 1}`, chunk_ids: group.map((c) => c.id) });
  }
  return { topics: topics.slice(0, 15) };
}

const QUERIES = ["abstract light waves", "minimal geometric shapes", "flowing particles", "calm ocean surface", "night sky stars"];

function mockScript(user: string) {
  const chunks = parseChunks(user);
  const kind = (/kind: (concept|quiz|recap)/.exec(user)?.[1] ?? "concept") as "concept" | "quiz" | "recap";
  const topic = /Topic: (.+)/.exec(user)?.[1]?.trim() ?? "Your notes";
  const pool = chunks.flatMap((c) => sentences(c.text).map((s) => ({ id: c.id, s })));
  if (pool.length === 0) pool.push({ id: chunks[0]?.id ?? "c_missing", s: "These notes cover the topic in brief." });
  const pick = (i: number) => pool[i % pool.length]!;
  /** Join sentences of the same chunk from i onward until n words, so short sentences still fill a scene. */
  const longText = (i: number, n: number) => {
    const { id } = pick(i);
    const same = pool.filter((p) => p.id === id).map((p) => p.s);
    const start = Math.max(0, same.indexOf(pick(i).s));
    let text = "";
    for (let k = 0; k < same.length && text.split(" ").length < n; k++) text += " " + same[(start + k) % same.length];
    return words(text, n);
  };
  const sceneCount = kind === "quiz" ? 2 : 3;
  const scenes = Array.from({ length: sceneCount }, (_, i) => {
    const { id, s } = pick(i);
    return {
      id: `s${i + 1}`,
      on_screen: words(s, 7).replace(/[.!?,;:]$/, ""),
      narration: longText(i, kind === "quiz" ? 16 : 22),
      emphasis: [words(s, 1)],
      media_query: QUERIES[i % QUERIES.length]!,
      citations: [id],
    };
  });
  const reel: Record<string, unknown> = {
    kind,
    title: words(topic, 6).slice(0, 60),
    hook: `What do your notes say about ${words(topic, 5)}?`.slice(0, 90),
    scenes,
    takeaway: words(pick(0).s, 16).slice(0, 118),
    mood: "focus",
    tone: "dark",
  };
  if (kind === "quiz") {
    const answer = words(pick(0).s, 8).slice(0, 78);
    const distractors = [pick(1).s, pick(2).s, pick(3).s]
      .map((s) => words(s, 8).slice(0, 78))
      .filter((d) => d !== answer);
    const options = [answer, ...new Set(distractors)].slice(0, 4);
    while (options.length < 3) options.push(`None of the above (${options.length})`);
    reel.quiz = {
      question: `Which statement matches your notes on ${words(topic, 4)}?`.slice(0, 140),
      options,
      answer_index: 0,
      explanation: `Your notes say: ${words(pick(0).s, 25)}`.slice(0, 240),
      citations: [pick(0).id],
    };
  }
  return reel;
}

function mockVerify(user: string) {
  const ids = [...user.matchAll(/<scene id="([^"]+)">/g)].map((m) => m[1]!);
  return { results: ids.map((scene_id) => ({ scene_id, supported: true, reason: "mock" })) };
}
