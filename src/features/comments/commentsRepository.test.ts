import { describe, expect, it, vi } from "vitest";
import type { SebastianSqliteDatabase } from "../storage/sqliteDatabase";
import type { CommentItem, CommentSet } from "./commentTypes";
import { createLocalStorageCommentsRepository, createSqliteCommentsRepository } from "./commentsRepository";

const createMemoryStorage = (): Storage => {
  const store = new Map<string, string>();

  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => store.delete(key),
    setItem: (key, value) => store.set(key, value)
  };
};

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

const sampleCommentSet = (overrides: Partial<CommentSet> = {}): CommentSet => ({
  id: "comment-set-uncategorized",
  name: "未分類",
  createdAt: "2026-06-15T00:00:00.000Z",
  updatedAt: "2026-06-15T00:00:00.000Z",
  lastUsedAt: null,
  ...overrides
});

const createDatabase = (comments: CommentItem[] = [], commentSets: CommentSet[] = [sampleCommentSet()]): SebastianSqliteDatabase => ({
  getAppMeta: vi.fn(async () => null),
  setAppMeta: vi.fn(async () => undefined),
  listAssetFolders: vi.fn(async () => []),
  upsertAssetFolder: vi.fn(async () => undefined),
  listAssets: vi.fn(async () => []),
  replaceAssets: vi.fn(async () => undefined),
  getDocumentText: vi.fn(async () => null),
  listDocumentTexts: vi.fn(async () => []),
  refreshDocumentTexts: vi.fn(async () => []),
  refreshDocumentTextsForFolders: vi.fn(async () => []),
  extractDocumentText: vi.fn(async () => {
    throw new Error("not configured");
  }),
  listParts: vi.fn(async () => []),
  savePart: vi.fn(async () => undefined),
  deletePart: vi.fn(async () => undefined),
  getSetting: vi.fn(async () => null),
  setSetting: vi.fn(async () => undefined),
  listMaterialSets: vi.fn(async () => []),
  saveMaterialSet: vi.fn(async () => undefined),
  deleteMaterialSet: vi.fn(async () => undefined),
  listMaterialSetFolders: vi.fn(async () => []),
  addMaterialSetFolder: vi.fn(async () => undefined),
  replaceMaterialSetFolders: vi.fn(async () => undefined),
  listMaterialSetPartIds: vi.fn(async () => []),
  addMaterialSetPart: vi.fn(async () => undefined),
  listAgentThreads: vi.fn(async () => []),
  saveAgentThread: vi.fn(async () => undefined),
  deleteAgentThread: vi.fn(async () => undefined),
  listComments: vi.fn(async () => [...comments]),
  listCommentSets: vi.fn(async () => [...commentSets]),
  saveComment: vi.fn(async (comment: CommentItem) => {
    const index = comments.findIndex((candidate) => candidate.id === comment.id);

    if (index >= 0) {
      comments[index] = comment;
      return;
    }

    comments.push(comment);
  }),
  saveCommentSet: vi.fn(async (commentSet: CommentSet) => {
    const index = commentSets.findIndex((candidate) => candidate.id === commentSet.id);

    if (index >= 0) {
      commentSets[index] = commentSet;
      return;
    }

    commentSets.push(commentSet);
  }),
  deleteComment: vi.fn(async (id: string) => {
    const index = comments.findIndex((comment) => comment.id === id);

    if (index >= 0) {
      comments.splice(index, 1);
    }

  }),
  deleteCommentSet: vi.fn(async (id: string) => {
    const index = commentSets.findIndex((commentSet) => commentSet.id === id);

    if (index >= 0) {
      commentSets.splice(index, 1);
    }

    comments.forEach((comment) => {
      if (comment.commentSetId === id) {
        comment.commentSetId = "comment-set-uncategorized";
      }
    });
  }),
  updateCommentLastUsedAt: vi.fn(async (id: string, lastUsedAt: string) => {
    const comment = comments.find((candidate) => candidate.id === id);

    if (comment) {
      comment.lastUsedAt = lastUsedAt;
    }
  })
});

describe("commentsRepository", () => {
  it("saves, lists, updates, deletes, and searches comments in localStorage", async () => {
    const repository = createLocalStorageCommentsRepository(
      createMemoryStorage(),
      () => "2026-06-15T00:00:00.000Z"
    );

    await repository.save(sampleComment());
    await repository.save(sampleComment({ title: "更新コメント", updatedAt: "2026-06-15T01:00:00.000Z" }));

    await expect(repository.list()).resolves.toMatchObject([{ id: "comment-1", title: "更新コメント" }]);
    await expect(repository.search("根拠")).resolves.toMatchObject([{ id: "comment-1" }]);

    await repository.delete("comment-1");

    await expect(repository.list()).resolves.toEqual([]);
  });

  it("saves comment sets and moves their comments to uncategorized on delete in localStorage", async () => {
    const repository = createLocalStorageCommentsRepository(
      createMemoryStorage(),
      () => "2026-06-15T00:00:00.000Z"
    );
    const reportSet = sampleCommentSet({ id: "comment-set-report", name: "レポート採点" });
    await repository.saveSet(reportSet);
    await repository.save(sampleComment({ id: "comment-2", commentSetId: "comment-set-report" }));

    await expect(repository.listSets()).resolves.toEqual([sampleCommentSet(), reportSet]);

    await repository.deleteSet("comment-set-report");

    await expect(repository.listSets()).resolves.toEqual([sampleCommentSet()]);
    await expect(repository.list()).resolves.toEqual([
      sampleComment({ id: "comment-2", commentSetId: "comment-set-uncategorized" })
    ]);
  });

  it("updates last_used_at when a comment is copied", async () => {
    const repository = createLocalStorageCommentsRepository(
      createMemoryStorage(),
      () => "2026-06-15T02:00:00.000Z"
    );
    await repository.save(sampleComment());

    await repository.markCopied("comment-1");

    await expect(repository.list()).resolves.toMatchObject([
      { id: "comment-1", lastUsedAt: "2026-06-15T02:00:00.000Z" }
    ]);
  });

  it("uses SQLite comment set operations without touching material set part links", async () => {
    const database = createDatabase([sampleComment()]);
    const repository = createSqliteCommentsRepository(database, () => "2026-06-15T02:00:00.000Z");
    const reportSet = sampleCommentSet({ id: "comment-set-report", name: "レポート採点" });

    await repository.saveSet(reportSet);
    await repository.save(sampleComment({ id: "comment-2" }));
    await repository.markCopied("comment-1");
    await expect(repository.listSets()).resolves.toEqual([sampleCommentSet(), reportSet]);
    await repository.delete("comment-1");
    await repository.deleteSet("comment-set-report");

    expect(database.saveCommentSet).toHaveBeenCalledWith(reportSet);
    expect(database.saveComment).toHaveBeenCalledWith(sampleComment({ id: "comment-2" }));
    expect(database.updateCommentLastUsedAt).toHaveBeenCalledWith("comment-1", "2026-06-15T02:00:00.000Z");
    expect(database.deleteComment).toHaveBeenCalledWith("comment-1");
    expect(database.deleteCommentSet).toHaveBeenCalledWith("comment-set-report");
    expect(database.addMaterialSetPart).not.toHaveBeenCalled();
  });
});
