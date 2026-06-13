import { describe, expect, it } from "vitest";
import { DEFAULT_SEARCH_TARGET, SEARCH_TARGET_OPTIONS } from "./searchTargets";

describe("searchTargets", () => {
  it("keeps local search targets ordered as images, documents, parts", () => {
    expect(SEARCH_TARGET_OPTIONS.map((option) => option.value)).toEqual(["images", "documents", "parts"]);
    expect(SEARCH_TARGET_OPTIONS.map((option) => option.label)).toEqual(["画像", "文書", "パーツ"]);
  });

  it("uses images as the initial search target", () => {
    expect(DEFAULT_SEARCH_TARGET).toBe("images");
  });
});
