import { describe, expect, it, vi } from "vitest";
import type { Part } from "../../types/part";
import type { SebastianSqliteDatabase } from "../storage/sqliteDatabase";
import { createSqlitePartsRepository } from "./partsRepository";

const samplePart = (overrides: Partial<Part> = {}): Part => ({
  id: "part-1",
  kind: "text",
  title: "導入の問い",
  category: "問い",
  tags: ["世界史", "導入"],
  body: "この時代の人々は何を大切にしていたのだろうか。",
  createdAt: "2026-06-11T00:00:00.000Z",
  updatedAt: "2026-06-11T00:00:00.000Z",
  ...overrides
});

const createDatabase = (parts: Part[] = []): SebastianSqliteDatabase => ({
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
  listParts: vi.fn(async () => [...parts]),
  savePart: vi.fn(async (part: Part) => {
    const index = parts.findIndex((candidate) => candidate.id === part.id);

    if (index >= 0) {
      parts[index] = part;
      return;
    }

    parts.push(part);
  }),
  deletePart: vi.fn(async (id: string) => {
    const index = parts.findIndex((part) => part.id === id);

    if (index >= 0) {
      parts.splice(index, 1);
    }
  }),
  listComments: vi.fn(async () => []),
  listCommentSets: vi.fn(async () => []),
  saveComment: vi.fn(async () => undefined),
  saveCommentSet: vi.fn(async () => undefined),
  deleteComment: vi.fn(async () => undefined),
  deleteCommentSet: vi.fn(async () => undefined),
  updateCommentLastUsedAt: vi.fn(async () => undefined),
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
  deleteAgentThread: vi.fn(async () => undefined)
});

describe("createSqlitePartsRepository", () => {
  it("saves, lists, and deletes parts through SQLite", async () => {
    const database = createDatabase();
    const repository = createSqlitePartsRepository(database);

    await repository.save(samplePart());
    await expect(repository.list()).resolves.toEqual([samplePart()]);

    await repository.delete("part-1");

    await expect(repository.list()).resolves.toEqual([]);
    expect(database.savePart).toHaveBeenCalledWith(samplePart());
    expect(database.deletePart).toHaveBeenCalledWith("part-1");
  });

  it("searches parts using the existing matching logic", async () => {
    const repository = createSqlitePartsRepository(
      createDatabase([
        samplePart({ title: "Period opener" }),
        samplePart({
          id: "part-2",
          title: "まとめ文",
          category: "説明",
          tags: ["地理"],
          body: "扇状地の特徴を整理する。",
          createdAt: "2026-06-11T02:00:00.000Z",
          updatedAt: "2026-06-11T02:00:00.000Z"
        })
      ])
    );

    await expect(repository.search("PEriod")).resolves.toMatchObject([{ id: "part-1" }]);
    await expect(repository.search("地理")).resolves.toEqual([]);
    await expect(repository.search("扇状地")).resolves.toMatchObject([{ id: "part-2" }]);
    await expect(repository.search("not-found")).resolves.toEqual([]);
  });
});
