import { describe, expect, it } from "vitest";
import type { Part } from "../../types/part";
import {
  getPartSearchResults,
  markPartUsed,
  matchesPartQuery,
  sortPartsForSuggestions
} from "./partSearch";

const samplePart = (overrides: Partial<Part> = {}): Part => ({
  id: "part-1",
  kind: "text",
  title: "導入の問い",
  category: "問い",
  tags: ["世界史", "導入"],
  body: "この時代の人々は何を大切にしていたのだろうか。",
  createdAt: "2026-06-10T00:00:00.000Z",
  updatedAt: "2026-06-10T00:00:00.000Z",
  ...overrides
});

describe("partSearch", () => {
  it("matches a title", () => {
    expect(matchesPartQuery(samplePart({ title: "Period opener" }), "period")).toBe(true);
  });

  it("does not match a category", () => {
    expect(matchesPartQuery(samplePart({ category: "まとめ" }), "まとめ")).toBe(false);
  });

  it("does not match a tag", () => {
    expect(matchesPartQuery(samplePart({ tags: ["World History"] }), "world")).toBe(false);
  });

  it("matches a body", () => {
    expect(matchesPartQuery(samplePart({ body: "扇状地の特徴を整理する。" }), "扇状地")).toBe(true);
  });

  it("matches docx parts by title and kind label without requiring body text", () => {
    const part = samplePart({
      kind: "docx",
      title: "実験プリント",
      body: "",
      filePath: "C:\\AppData\\office-parts\\part-1.docx"
    });

    expect(matchesPartQuery(part, "実験")).toBe(true);
    expect(matchesPartQuery(part, "docx")).toBe(true);
    expect(matchesPartQuery(part, "Word")).toBe(true);
    expect(matchesPartQuery(part, "扇状地")).toBe(false);
  });

  it("matches every part when the query is empty", () => {
    expect(matchesPartQuery(samplePart(), "   ")).toBe(true);
  });

  it("does not match an unrelated query", () => {
    expect(matchesPartQuery(samplePart(), "地理")).toBe(false);
  });

  it("matches all query terms across title and body", () => {
    const part = samplePart({
      title: "細胞の導入",
      category: "確認問題",
      tags: ["分裂"],
      body: "観察結果をもとに考える。"
    });

    expect(matchesPartQuery(part, "細胞 観察")).toBe(true);
    expect(matchesPartQuery(part, "細胞 分裂")).toBe(false);
  });

  it("sorts normal suggestions by last used first and updated time after unused parts", () => {
    const parts = [
      samplePart({ id: "old-used", lastUsedAt: "2026-06-11T00:00:00.000Z" }),
      samplePart({ id: "unused-new", updatedAt: "2026-06-12T00:00:00.000Z" }),
      samplePart({ id: "new-used", lastUsedAt: "2026-06-12T01:00:00.000Z" }),
      samplePart({ id: "unused-old", updatedAt: "2026-06-09T00:00:00.000Z" })
    ];

    expect(sortPartsForSuggestions(parts).map((part) => part.id)).toEqual([
      "new-used",
      "old-used",
      "unused-new",
      "unused-old"
    ]);
  });

  it("returns up to twenty suggestions when the query is empty", () => {
    const parts = Array.from({ length: 22 }, (_, index) =>
      samplePart({
        id: `part-${index}`,
        lastUsedAt: `2026-06-12T${String(index).padStart(2, "0")}:00:00.000Z`
      })
    );

    const results = getPartSearchResults(parts, "");

    expect(results).toHaveLength(20);
    expect(results.map((part) => part.id).slice(0, 3)).toEqual(["part-21", "part-20", "part-19"]);
  });

  it("uses updatedAt as the fallback order for empty-query suggestions without lastUsedAt", () => {
    const parts = [
      samplePart({ id: "old", updatedAt: "2026-06-10T00:00:00.000Z" }),
      samplePart({ id: "new", updatedAt: "2026-06-12T00:00:00.000Z" }),
      samplePart({ id: "middle", updatedAt: "2026-06-11T00:00:00.000Z" })
    ];

    expect(getPartSearchResults(parts, "").map((part) => part.id)).toEqual(["new", "middle", "old"]);
  });

  it("prioritizes favorites, last used, then updated time in part search results", () => {
    const parts = [
      samplePart({ id: "recent", title: "問い A", lastUsedAt: "2026-06-12T00:00:00.000Z" }),
      samplePart({ id: "favorite-old", title: "問い B", isFavorite: true, updatedAt: "2026-06-09T00:00:00.000Z" }),
      samplePart({ id: "favorite-new", title: "問い C", isFavorite: true, updatedAt: "2026-06-13T00:00:00.000Z" }),
      samplePart({ id: "unused-new", title: "問い D", updatedAt: "2026-06-12T02:00:00.000Z" }),
      samplePart({ id: "unused-old", title: "問い E", updatedAt: "2026-06-10T00:00:00.000Z" }),
      samplePart({ id: "sixth", title: "問い F", updatedAt: "2026-06-08T00:00:00.000Z" }),
      samplePart({ id: "unmatched", title: "説明" })
    ];

    expect(getPartSearchResults(parts, "問い").map((part) => part.id)).toEqual([
      "favorite-new",
      "favorite-old",
      "recent",
      "unused-new",
      "unused-old",
      "sixth"
    ]);
  });

  it("returns up to twenty matching parts when the query is not empty", () => {
    const parts = [
      ...Array.from({ length: 22 }, (_, index) =>
        samplePart({
          id: `part-${index}`,
          title: `問い ${index}`,
          updatedAt: `2026-06-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`
        })
      ),
      samplePart({ id: "unmatched", title: "説明" })
    ];

    expect(getPartSearchResults(parts, "問い")).toHaveLength(20);
  });

  it("orders search results by favorite, then lastUsedAt, then updatedAt", () => {
    const parts = [
      samplePart({
        id: "non-favorite-used",
        title: "問い",
        lastUsedAt: "2026-06-12T00:00:00.000Z",
        updatedAt: "2026-06-09T00:00:00.000Z"
      }),
      samplePart({
        id: "favorite-updated-new",
        title: "問い",
        isFavorite: true,
        updatedAt: "2026-06-12T00:00:00.000Z"
      }),
      samplePart({
        id: "favorite-used",
        title: "問い",
        isFavorite: true,
        lastUsedAt: "2026-06-11T00:00:00.000Z",
        updatedAt: "2026-06-08T00:00:00.000Z"
      }),
      samplePart({
        id: "non-favorite-updated-new",
        title: "問い",
        updatedAt: "2026-06-11T00:00:00.000Z"
      }),
      samplePart({
        id: "favorite-updated-old",
        title: "問い",
        isFavorite: true,
        updatedAt: "2026-06-10T00:00:00.000Z"
      })
    ];

    expect(getPartSearchResults(parts, "問い").map((part) => part.id)).toEqual([
      "favorite-used",
      "favorite-updated-new",
      "favorite-updated-old",
      "non-favorite-used",
      "non-favorite-updated-new"
    ]);
  });

  it("marks a part as used without changing updatedAt", () => {
    const part = samplePart({
      useCount: 2,
      updatedAt: "2026-06-10T00:00:00.000Z"
    });

    expect(markPartUsed(part, new Date("2026-06-12T03:00:00.000Z"))).toEqual({
      ...part,
      useCount: 3,
      lastUsedAt: "2026-06-12T03:00:00.000Z"
    });
  });

  it("sets useCount to one when marking a part without useCount", () => {
    expect(markPartUsed(samplePart(), new Date("2026-06-12T03:00:00.000Z")).useCount).toBe(1);
  });

  it("does not mutate the original part when marking it as used", () => {
    const part = samplePart({ useCount: 2 });
    const original = { ...part, tags: [...part.tags] };

    markPartUsed(part, new Date("2026-06-12T03:00:00.000Z"));

    expect(part).toEqual(original);
  });
});
