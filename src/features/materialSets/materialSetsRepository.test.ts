import { describe, expect, it, vi } from "vitest";
import type { SebastianSqliteDatabase } from "../storage/sqliteDatabase";
import {
  ALL_MATERIAL_SETS_ID,
  MATERIAL_SET_LAST_SELECTED_SETTING_KEY,
  createLocalStorageMaterialSetsRepository,
  createSqliteMaterialSetsRepository,
  getAssetFolderStorageId
} from "./materialSetsRepository";

const createDatabase = (): SebastianSqliteDatabase => ({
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

describe("createSqliteMaterialSetsRepository", () => {
  it("creates, renames, and deletes material sets through SQLite", async () => {
    const database = createDatabase();
    const repository = createSqliteMaterialSetsRepository(database, () => "2026-06-14T00:00:00.000Z", () => "set-1");

    const created = await repository.create({
      name: "生物基礎",
      description: "高校1年向け",
      agentInstructions: "用語は生物基礎範囲に抑える。"
    });

    expect(created).toEqual({
      id: "set-1",
      name: "生物基礎",
      description: "高校1年向け",
      agentInstructions: "用語は生物基礎範囲に抑える。",
      createdAt: "2026-06-14T00:00:00.000Z",
      updatedAt: "2026-06-14T00:00:00.000Z",
      lastUsedAt: "2026-06-14T00:00:00.000Z"
    });
    expect(database.saveMaterialSet).toHaveBeenCalledWith(created);

    await repository.update("set-1", {
      name: "定期考査",
      description: "観点別評価",
      agentInstructions: "知識・思考・表現を分けて助言。"
    });

    expect(database.saveMaterialSet).toHaveBeenLastCalledWith({
      id: "set-1",
      name: "定期考査",
      description: "観点別評価",
      agentInstructions: "知識・思考・表現を分けて助言。",
      createdAt: "2026-06-14T00:00:00.000Z",
      updatedAt: "2026-06-14T00:00:00.000Z",
      lastUsedAt: "2026-06-14T00:00:00.000Z"
    });

    await repository.delete("set-1");

    expect(database.deleteMaterialSet).toHaveBeenCalledWith("set-1");
  });

  it("links image and document folders to a material set", async () => {
    const database = createDatabase();
    const repository = createSqliteMaterialSetsRepository(database);

    await repository.addFolder("set-1", "image", "C:\\Materials\\Biology");
    await repository.addFolder("set-1", "document", "C:\\Materials\\Tests");

    expect(database.addMaterialSetFolder).toHaveBeenCalledWith("set-1", "image:C:\\Materials\\Biology");
    expect(database.addMaterialSetFolder).toHaveBeenCalledWith("set-1", "document:C:\\Materials\\Tests");
    expect(getAssetFolderStorageId("image", "C:\\Materials\\Biology")).toBe("image:C:\\Materials\\Biology");
  });

  it("replaces linked folders without touching part links through SQLite", async () => {
    const database = createDatabase();
    const repository = createSqliteMaterialSetsRepository(database);

    await repository.replaceFolders("set-1", [
      { kind: "image", folderPath: "C:\\Materials\\Chemistry" },
      { kind: "document", folderPath: "C:\\Materials\\Chemistry" }
    ]);

    expect(database.replaceMaterialSetFolders).toHaveBeenCalledWith("set-1", [
      "image:C:\\Materials\\Chemistry",
      "document:C:\\Materials\\Chemistry"
    ]);
    expect(database.addMaterialSetPart).not.toHaveBeenCalled();
    expect(database.deleteMaterialSet).not.toHaveBeenCalled();
  });

  it("saves and restores the last selected material set with deleted-set fallback", async () => {
    const database = createDatabase();
    vi.mocked(database.getSetting).mockResolvedValue("missing-set");
    vi.mocked(database.listMaterialSets).mockResolvedValue([
      {
        id: "set-1",
        name: "生物基礎",
        description: "",
        agentInstructions: "",
        createdAt: "2026-06-14T00:00:00.000Z",
        updatedAt: "2026-06-14T00:00:00.000Z",
        lastUsedAt: null
      }
    ]);
    const repository = createSqliteMaterialSetsRepository(database);

    await repository.saveLastSelectedId("set-1");
    await expect(repository.loadLastSelectedId()).resolves.toBe(ALL_MATERIAL_SETS_ID);

    expect(database.setSetting).toHaveBeenCalledWith(MATERIAL_SET_LAST_SELECTED_SETTING_KEY, "set-1");
  });

  it("links parts to the selected material set", async () => {
    const database = createDatabase();
    const repository = createSqliteMaterialSetsRepository(database);

    await repository.addPart("set-1", "part-1");

    expect(database.addMaterialSetPart).toHaveBeenCalledWith("set-1", "part-1");
  });
});

describe("createLocalStorageMaterialSetsRepository", () => {
  it("replaces only the selected material set folder links and keeps part links", async () => {
    const storage = window.localStorage;
    storage.clear();
    const repository = createLocalStorageMaterialSetsRepository(
      storage,
      () => "2026-06-14T00:00:00.000Z",
      () => "material-set-1"
    );

    await repository.create({
      name: "生物基礎",
      description: "",
      agentInstructions: ""
    });
    await repository.addFolder("material-set-1", "image", "C:\\Materials\\Biology");
    await repository.addFolder("material-set-1", "document", "C:\\Materials\\Biology");
    await repository.addFolder("material-set-2", "image", "C:\\Materials\\Shared");
    await repository.addPart("material-set-1", "part-1");

    await repository.replaceFolders("material-set-1", [
      { kind: "image", folderPath: "C:\\Materials\\Chemistry" },
      { kind: "document", folderPath: "C:\\Materials\\Chemistry" }
    ]);

    await expect(repository.listFolders("material-set-1")).resolves.toEqual([
      {
        id: "image:C:\\Materials\\Chemistry",
        kind: "image",
        path: "C:\\Materials\\Chemistry",
        addedAt: "",
        updatedAt: ""
      },
      {
        id: "document:C:\\Materials\\Chemistry",
        kind: "document",
        path: "C:\\Materials\\Chemistry",
        addedAt: "",
        updatedAt: ""
      }
    ]);
    await expect(repository.listFolders("material-set-2")).resolves.toEqual([
      {
        id: "image:C:\\Materials\\Shared",
        kind: "image",
        path: "C:\\Materials\\Shared",
        addedAt: "",
        updatedAt: ""
      }
    ]);
    await expect(repository.listPartIds("material-set-1")).resolves.toEqual(["part-1"]);
  });
});
