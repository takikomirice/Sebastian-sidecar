import { describe, expect, it } from "vitest";
import { getQueryTerms, matchesAllQueryTerms } from "./queryTerms";

describe("queryTerms", () => {
  it("splits half-width spaces, full-width spaces, tabs, newlines, and repeated whitespace", () => {
    expect(getQueryTerms("  細胞 　分裂\t観察\n記録  ")).toEqual(["細胞", "分裂", "観察", "記録"]);
  });

  it("normalizes query terms case-insensitively with the ja-JP locale", () => {
    expect(getQueryTerms("  PHOTO Cell  ")).toEqual(["photo", "cell"]);
  });

  it("matches only when every query term appears somewhere in the searchable text", () => {
    expect(matchesAllQueryTerms("細胞の観察記録と分裂のまとめ", "細胞 分裂")).toBe(true);
    expect(matchesAllQueryTerms("細胞の観察記録", "細胞 分裂")).toBe(false);
  });

  it("treats an empty query as a match so callers can preserve empty-search behavior", () => {
    expect(matchesAllQueryTerms("anything", "  \t\n　")).toBe(true);
  });
});
