import { describe, expect, it } from "vitest";
import type { CommentItem } from "./commentTypes";
import { matchesCommentQuery, sortCommentsForList } from "./commentSearch";

const sampleComment = (overrides: Partial<CommentItem> = {}): CommentItem => ({
  id: "comment-1",
  commentSetId: "comment-set-uncategorized",
  title: "根拠が明確",
  body: "資料から読み取った根拠を使って説明できています。",
  category: "フィードバック",
  tags: ["資料読解", "根拠"],
  isFavorite: false,
  createdAt: "2026-06-15T00:00:00.000Z",
  updatedAt: "2026-06-15T00:00:00.000Z",
  lastUsedAt: null,
  ...overrides
});

describe("commentSearch", () => {
  it("matches title, body, category, and tags case-insensitively", () => {
    const comment = sampleComment({ title: "Evidence note" });

    expect(matchesCommentQuery(comment, "evidence")).toBe(true);
    expect(matchesCommentQuery(comment, "資料")).toBe(true);
    expect(matchesCommentQuery(comment, "フィードバック")).toBe(true);
    expect(matchesCommentQuery(comment, "根拠")).toBe(true);
    expect(matchesCommentQuery(comment, "not-found")).toBe(false);
  });

  it("matches all query terms across title, body, category, and tags", () => {
    const comment = sampleComment({
      title: "細胞の説明",
      body: "分裂の流れを資料から読み取れています。",
      category: "理科",
      tags: ["根拠"]
    });

    expect(matchesCommentQuery(comment, "細胞 分裂 根拠")).toBe(true);
    expect(matchesCommentQuery(comment, "細胞 分裂 歴史")).toBe(false);
  });

  it("sorts favorites first, then last-used, then updated time", () => {
    const sorted = sortCommentsForList([
      sampleComment({ id: "old", updatedAt: "2026-06-15T01:00:00.000Z" }),
      sampleComment({
        id: "favorite",
        isFavorite: true,
        updatedAt: "2026-06-15T00:00:00.000Z"
      }),
      sampleComment({
        id: "used",
        lastUsedAt: "2026-06-15T03:00:00.000Z",
        updatedAt: "2026-06-15T00:00:00.000Z"
      }),
      sampleComment({ id: "updated", updatedAt: "2026-06-15T02:00:00.000Z" })
    ]);

    expect(sorted.map((comment) => comment.id)).toEqual(["favorite", "used", "updated", "old"]);
  });
});
