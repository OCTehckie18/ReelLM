import { describe, expect, it } from "vitest";
import { highlightRange } from "../components/feed/PageViewer";

describe("highlightRange", () => {
  const page = "Intro text. Photosynthesis turns light into chemical energy in plants. More text follows here.";

  it("finds the cited chunk inside the page", () => {
    const chunk = "Photosynthesis turns light into chemical energy in plants.";
    const r = highlightRange(page, chunk);
    expect(r).not.toBeNull();
    expect(page.slice(r![0], r![1])).toBe(chunk);
  });

  it("falls back to a shorter probe when the chunk runs past the page", () => {
    const chunk = "Photosynthesis turns light into chemical energy in plants. More text follows here. Next page starts";
    const r = highlightRange(page, chunk);
    expect(r?.[0]).toBe(page.indexOf("Photosynthesis"));
    expect(r?.[1]).toBe(page.length);
  });

  it("returns null when nothing matches or there is no chunk", () => {
    expect(highlightRange(page, "Completely unrelated words here")).toBeNull();
    expect(highlightRange(page, null)).toBeNull();
  });
});
