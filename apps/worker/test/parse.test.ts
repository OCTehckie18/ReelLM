import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { parsePdf } from "../src/pdf/parse";

async function makePdf(pageTexts: string[], js?: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const text of pageTexts) {
    const page = doc.addPage([400, 400]);
    page.drawText(text, { x: 20, y: 360, size: 12, font });
  }
  if (js) doc.addJavaScript("evil", js);
  return doc.save();
}

describe("parsePdf (isolated thread)", () => {
  it("extracts text per page with real page numbers", async () => {
    const r = await parsePdf(await makePdf(["Wave functions describe states.", "", "Operators act on states."]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.numPages).toBe(3);
    expect(r.pages.map((p) => p.page)).toEqual([1, 2, 3]);
    expect(r.pages[0]!.text).toContain("Wave functions describe states.");
    expect(r.pages[1]!.text).toBe("");
    expect(r.pages[2]!.text).toContain("Operators act on states.");
  });

  it("enforces the page limit", async () => {
    const r = await parsePdf(await makePdf(["a", "b", "c"]), { maxPages: 2 });
    expect(r).toMatchObject({ ok: false, code: "too_many_pages", numPages: 3 });
  });

  it("rejects bytes that are not a PDF", async () => {
    const r = await parsePdf(new TextEncoder().encode("MZ this is an exe renamed to .pdf"));
    expect(r).toMatchObject({ ok: false, code: "invalid" });
  });

  it("extracts text from a PDF with a JavaScript action without running it (S-03)", async () => {
    const marker = "globalThis.__pwned = true";
    const r = await parsePdf(await makePdf(["Safe text."], marker));
    expect(r.ok).toBe(true);
    expect((globalThis as Record<string, unknown>).__pwned).toBeUndefined();
  });

  it("times out instead of hanging", async () => {
    const r = await parsePdf(await makePdf(["x"]), { timeoutMs: 1 });
    expect(r).toMatchObject({ ok: false, code: "timeout" });
  });
});
