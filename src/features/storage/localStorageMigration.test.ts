import { describe, expect, it, vi } from "vitest";
import type { Part } from "../../types/part";
import type { CommentItem } from "../comments/commentTypes";
import type { SebastianSqliteDatabase } from "./sqliteDatabase";
import { LOCAL_STORAGE_MIGRATION_META_KEY, migrateLocalStorageToSqlite } from "./localStorageMigration";

type TestStorage = Storage & {
  values: Map<string, string>;
};

type TestDatabase = SebastianSqliteDatabase & {
  meta: Map<string, string>;
};

const createMemoryStorage = (): TestStorage => {
  const values = new Map<string, string>();

  return {
    values,
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => Array.from(values.keys())[index] ?? null,
    removeItem: (key) => values.delete(key),
    setItem: (key, value) => values.set(key, value)
  };
};

const createDatabase = (meta: Record<string, string> = {}): TestDatabase => {
  const metaValues = new Map(Object.entries(meta));

  return {
    meta: metaValues,
    getAppMeta: vi.fn(async (key: string) => metaValues.get(key) ?? null),
    setAppMeta: vi.fn(async (key: string, value: string) => {
      metaValues.set(key, value);
    }),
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
  };
};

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

describe("migrateLocalStorageToSqlite", () => {
  it("marks migration complete without writes when localStorage is empty", async () => {
    const storage = createMemoryStorage();
    const database = createDatabase();

    await expect(
      migrateLocalStorageToSqlite(database, storage, () => "2026-06-14T00:00:00.000Z")
    ).resolves.toEqual({ migrated: true });

    expect(database.upsertAssetFolder).not.toHaveBeenCalled();
    expect(database.savePart).not.toHaveBeenCalled();
    expect(database.setSetting).not.toHaveBeenCalled();
    expect(database.setAppMeta).toHaveBeenCalledWith(LOCAL_STORAGE_MIGRATION_META_KEY, "2026-06-14T00:00:00.000Z");
  });

  it("migrates folders, parts, and saved settings once without deleting localStorage", async () => {
    const storage = createMemoryStorage();
    storage.setItem(
      "sebastian.imageFolders.v0",
      JSON.stringify([{ id: "C:\\Images", path: "C:\\Images", addedAt: "2026-06-12T00:00:00.000Z" }])
    );
    storage.setItem(
      "sebastian.documentFolders.v0",
      JSON.stringify([{ id: "C:\\Docs", path: "C:\\Docs", addedAt: "2026-06-13T00:00:00.000Z" }])
    );
    storage.setItem("sebastian.parts.v0", JSON.stringify([samplePart()]));
    storage.setItem(
      "sebastian.comments.v0",
      JSON.stringify([{ ...sampleComment(), commentSetId: undefined }])
    );
    storage.setItem("sebastian.agent.reasoningEffort", "mid");
    storage.setItem("sebastian.agent.adapterKind", "codex");
    const database = createDatabase();

    await migrateLocalStorageToSqlite(database, storage, () => "2026-06-14T00:00:00.000Z");

    expect(database.upsertAssetFolder).toHaveBeenCalledWith({
      kind: "image",
      path: "C:\\Images",
      addedAt: "2026-06-12T00:00:00.000Z",
      updatedAt: "2026-06-14T00:00:00.000Z"
    });
    expect(database.upsertAssetFolder).toHaveBeenCalledWith({
      kind: "document",
      path: "C:\\Docs",
      addedAt: "2026-06-13T00:00:00.000Z",
      updatedAt: "2026-06-14T00:00:00.000Z"
    });
    expect(database.savePart).toHaveBeenCalledWith(samplePart());
    expect(database.saveCommentSet).toHaveBeenCalledWith({
      id: "comment-set-uncategorized",
      name: "未分類",
      createdAt: "2026-06-14T00:00:00.000Z",
      updatedAt: "2026-06-14T00:00:00.000Z",
      lastUsedAt: null
    });
    expect(database.saveComment).toHaveBeenCalledWith(sampleComment());
    expect(database.setSetting).toHaveBeenCalledWith("sebastian.agent.reasoningEffort", "mid");
    expect(database.setSetting).toHaveBeenCalledWith("sebastian.agent.adapterKind", "codex");
    expect(database.setAppMeta).toHaveBeenCalledWith(LOCAL_STORAGE_MIGRATION_META_KEY, "2026-06-14T00:00:00.000Z");
    expect(storage.getItem("sebastian.parts.v0")).toBe(JSON.stringify([samplePart()]));

    await migrateLocalStorageToSqlite(database, storage, () => "2026-06-15T00:00:00.000Z");

    expect(database.savePart).toHaveBeenCalledTimes(1);
    expect(database.upsertAssetFolder).toHaveBeenCalledTimes(2);
  });

  it("skips migration when the database already has the migration flag", async () => {
    const storage = createMemoryStorage();
    storage.setItem("sebastian.parts.v0", JSON.stringify([samplePart()]));
    const database = createDatabase({
      [LOCAL_STORAGE_MIGRATION_META_KEY]: "2026-06-13T00:00:00.000Z"
    });

    await migrateLocalStorageToSqlite(database, storage, () => "2026-06-14T00:00:00.000Z");

    expect(database.savePart).not.toHaveBeenCalled();
    expect(database.upsertAssetFolder).not.toHaveBeenCalled();
    expect(database.setAppMeta).not.toHaveBeenCalled();
  });

  it("does not reject when localStorage contains corrupted JSON", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const storage = createMemoryStorage();
    storage.setItem("sebastian.imageFolders.v0", "{broken");
    storage.setItem("sebastian.documentFolders.v0", JSON.stringify({ id: "not-array" }));
    storage.setItem("sebastian.parts.v0", "{broken");
    const database = createDatabase();

    await expect(
      migrateLocalStorageToSqlite(database, storage, () => "2026-06-14T00:00:00.000Z")
    ).resolves.toEqual({ migrated: true });

    expect(database.upsertAssetFolder).not.toHaveBeenCalled();
    expect(database.savePart).not.toHaveBeenCalled();
    expect(database.setAppMeta).toHaveBeenCalledWith(LOCAL_STORAGE_MIGRATION_META_KEY, "2026-06-14T00:00:00.000Z");
    expect(storage.getItem("sebastian.imageFolders.v0")).toBe("{broken");
    warn.mockRestore();
  });
});
