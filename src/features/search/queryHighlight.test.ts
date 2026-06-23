import { describe, expect, it } from "vitest";
import { getHighlightedTextSegments } from "./queryHighlight";

describe("queryHighlight", () => {
  it("returns plain text when the query is empty", () => {
    expect(getHighlightedTextSegments("Cell Biology", " \t　")).toEqual([
      { text: "Cell Biology", isHighlighted: false }
    ]);
  });

  it("highlights terms split by half-width and full-width whitespace case-insensitively", () => {
    expect(getHighlightedTextSegments("Cell Biology lesson", "cell　biology")).toEqual([
      { text: "Cell", isHighlighted: true },
      { text: " ", isHighlighted: false },
      { text: "Biology", isHighlighted: true },
      { text: " lesson", isHighlighted: false }
    ]);
  });

  it("keeps non-matching text in order around multiple matches", () => {
    expect(getHighlightedTextSegments("細胞呼吸ではATPが合成されます", "細胞 ATP")).toEqual([
      { text: "細胞", isHighlighted: true },
      { text: "呼吸では", isHighlighted: false },
      { text: "ATP", isHighlighted: true },
      { text: "が合成されます", isHighlighted: false }
    ]);
  });
});
