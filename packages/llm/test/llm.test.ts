import { describe, expect, it, vi } from "vitest";
import { Outline, Reel, Verification, outlinePrompt, scriptPrompt, validateReel, verifyPrompt } from "@reellm/core";
import { createProvider, GroqProvider, MockProvider, parseJsonObject, RateLimitedError, ProviderError, retryAfterMs } from "../src";

const text =
  "The wave function describes the quantum state of a particle. Its squared magnitude gives a probability density. " +
  "Measurement collapses the wave function to an eigenstate. Operators represent observable quantities like energy and momentum. " +
  "The Schrodinger equation governs how the state evolves in time.";
const chunks = [
  { id: "c_aaa", pageStart: 1, pageEnd: 1, text },
  { id: "c_bbb", pageStart: 2, pageEnd: 2, text: text.split(" ").reverse().join(" ") + "." },
];

function groqWith(response: Response) {
  const fetchImpl = vi.fn(async () => response) as unknown as typeof fetch;
  return new GroqProvider({ apiKey: "k", models: { outline: "m", script: "m", verify: "m", chat: "m" }, fetchImpl });
}
const req = { system: "s", user: "u", json: true, maxTokens: 100, temperature: 0.9, stage: "script" as const };

describe("MockProvider", () => {
  it("produces a schema-valid outline from prompt chunks", async () => {
    const p = outlinePrompt(chunks, 15);
    const out = await new MockProvider().complete({ ...p, json: true, maxTokens: 500, temperature: 0, stage: "outline" });
    const parsed = Outline.parse(JSON.parse(out.text));
    expect(parsed.topics.flatMap((t) => t.chunk_ids)).toEqual(["c_aaa", "c_bbb"]);
  });

  it.each(["concept", "quiz"] as const)("produces a %s reel that passes validation", async (kind) => {
    const p = scriptPrompt({ topicTitle: "Wave functions", position: 0, total: 3, kind, tone: "dark", chunks });
    const out = await new MockProvider().complete({ ...p, json: true, maxTokens: 1200, temperature: 0.3, stage: "script" });
    const reel = Reel.parse(JSON.parse(out.text));
    expect(reel.kind).toBe(kind);
    expect(validateReel(reel, ["c_aaa", "c_bbb"], kind)).toEqual([]);
  });

  it("marks every scene supported when verifying", async () => {
    const p = verifyPrompt([{ id: "s1", narration: "n", citedText: "t" }, { id: "s2", narration: "n", citedText: "t" }]);
    const out = await new MockProvider().complete({ ...p, json: true, maxTokens: 300, temperature: 0, stage: "verify" });
    expect(Verification.parse(JSON.parse(out.text)).results.every((r) => r.supported)).toBe(true);
  });
});

describe("GroqProvider", () => {
  it("returns text and token usage, capping temperature at 0.4", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ model: "m", choices: [{ message: { content: "{}" } }], usage: { prompt_tokens: 5, completion_tokens: 2 } })),
    );
    const g = new GroqProvider({ apiKey: "k", models: { outline: "m", script: "m", verify: "m", chat: "m" }, fetchImpl: fetchImpl as unknown as typeof fetch });
    const r = await g.complete(req);
    expect(r).toMatchObject({ text: "{}", promptTokens: 5, completionTokens: 2 });
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.temperature).toBe(0.4);
    expect(body.response_format).toEqual({ type: "json_object" });
  });

  it("maps 429 to RateLimitedError using retry-after (U-22)", async () => {
    const err = await groqWith(new Response("slow", { status: 429, headers: { "retry-after": "7" } }))
      .complete(req)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RateLimitedError);
    expect((err as RateLimitedError).retryAfterMs).toBe(7000);
  });

  it("maps 5xx to a retriable ProviderError without echoing the body", async () => {
    const err = await groqWith(new Response("secret prompt echo", { status: 503 })).complete(req).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect((err as Error).message).not.toContain("secret");
  });

  it("parses retry-after dates and defaults", () => {
    expect(retryAfterMs(null)).toBe(10_000);
    expect(retryAfterMs("0.2")).toBe(1000);
    expect(retryAfterMs(new Date(Date.now() + 5000).toUTCString())).toBeGreaterThan(3000);
  });
});

describe("helpers", () => {
  it("parses JSON with fences or surrounding prose (U-26)", () => {
    expect(parseJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonObject('Sure! {"a":2} done')).toEqual({ a: 2 });
    expect(() => parseJsonObject("nope")).toThrow(/not valid JSON/);
  });
  it("needs a key and models for groq", () => {
    expect(createProvider({ provider: "mock" }).name).toBe("mock");
    expect(() => createProvider({ provider: "groq" })).toThrow(/GROQ_API_KEY/);
    expect(() => createProvider({ provider: "groq", groqApiKey: "k", models: { script: "m" } })).toThrow(/LLM_MODEL_/);
  });
});

describe("parseJsonObject null handling", () => {
  it("treats null optional fields as absent, at any depth", () => {
    expect(parseJsonObject('{"kind":"concept","quiz":null,"scenes":[{"id":"s1","equation":null,"emphasis":["a"]}]}')).toEqual({
      kind: "concept",
      scenes: [{ id: "s1", emphasis: ["a"] }],
    });
  });
});
