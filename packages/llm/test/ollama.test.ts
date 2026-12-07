import { describe, expect, it } from "vitest";
import { createProvider, OllamaProvider, ProviderError, stripThinking } from "../src";

const models = { outline: "m-o", script: "m-s", verify: "m-v", chat: "m-c" };
const req = { system: "sys", user: "usr", json: true, maxTokens: 300, temperature: 0.9, stage: "script" as const };

function fakeFetch(handler: (url: string, body: Record<string, unknown>) => Response) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    calls.push({ url: String(url), body });
    return handler(String(url), body);
  }) as typeof fetch;
  return { impl, calls };
}

describe("OllamaProvider", () => {
  it("calls /api/chat with the stage's model, JSON format, no thinking and a large context", async () => {
    const f = fakeFetch(() =>
      Response.json({ model: "m-s", message: { content: '{"ok":true}' }, prompt_eval_count: 120, eval_count: 30 }),
    );
    const p = new OllamaProvider({ models, baseUrl: "http://host:11434/", fetchImpl: f.impl });
    const r = await p.complete(req);

    expect(f.calls[0]!.url).toBe("http://host:11434/api/chat");
    expect(f.calls[0]!.body).toMatchObject({
      model: "m-s",
      stream: false,
      think: false,
      keep_alive: "30m",
      format: "json",
      options: { num_ctx: 8192, num_predict: 300, temperature: 0.4 }, // temperature capped (PRD §9.2)
    });
    expect(r).toMatchObject({ text: '{"ok":true}', promptTokens: 120, completionTokens: 30 });
  });

  it("omits format for non-JSON requests and strips <think> blocks from the answer", async () => {
    const f = fakeFetch(() => Response.json({ message: { content: "<think>hmm</think>\nAnswer." } }));
    const r = await new OllamaProvider({ models, fetchImpl: f.impl }).complete({ ...req, json: false, stage: "chat" });
    expect(f.calls[0]!.body.format).toBeUndefined();
    expect(f.calls[0]!.body.model).toBe("m-c");
    expect(r.text).toBe("Answer.");
  });

  it("explains a missing model, an unreachable server and a timeout without echoing the prompt", async () => {
    const missing = fakeFetch(() => new Response("model 'm-s' not found", { status: 404 }));
    await expect(new OllamaProvider({ models, fetchImpl: missing.impl }).complete(req)).rejects.toThrow(/ollama pull m-s/);

    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(new OllamaProvider({ models, fetchImpl: down }).complete(req)).rejects.toThrow(/not reachable/);

    const slow = (async () => {
      throw new DOMException("timed out", "TimeoutError");
    }) as unknown as typeof fetch;
    const err = await new OllamaProvider({ models, fetchImpl: slow }).complete(req).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect((err as Error).message).toMatch(/too slow/);
    expect((err as Error).message).not.toContain("usr");
  });
});

describe("createProvider with ollama", () => {
  it("needs no API key but needs a model for every stage", () => {
    expect(createProvider({ provider: "ollama", models }).name).toBe("ollama");
    expect(() => createProvider({ provider: "ollama", models: { script: "x" } })).toThrow(/LLM_MODEL_\* for stages: outline, verify, chat/);
  });
});

describe("stripThinking", () => {
  it("leaves normal text alone", () => {
    expect(stripThinking('{"a":1}')).toBe('{"a":1}');
  });
});
