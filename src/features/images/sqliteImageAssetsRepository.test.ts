import { describe, expect, it, vi } from "vitest";
import type { ImageAsset } from "../../types/image";
import type { SebastianSqliteDatabase } from "../storage/sqliteDatabase";
import { createSqliteImageAssetsRepository } from "./imageAssetsRepository";

const sampleImage = (overrides: Partial<ImageAsset> = {}): ImageAsset => ({
  id: "C:\\Materials\\Maps\\edo-map.jpg",
  fileName: "edo-map.jpg",
  filePath: "C:\\Materials\\Maps\\edo-map.jpg",
  parentPath: "C:\\Materials\\Maps",
  parentFolderName: "Maps",
  extension: ".jpg",
  modifiedAt: "2026-06-10T00:00:00.000Z",
  kind: "image",
  size: 128,
  ...overrides
});

const createDatabase = (folders: Awaited<ReturnType<SebastianSqliteDatabase["listAssetFolders"]>> = []): SebastianSqliteDatabase => ({
  getAppMeta: vi.fn(async () => null),
  setAppMeta: vi.fn(async () => undefined),
  listAssetFolders: vi.fn(async (kind) => folders.filter((folder) => folder.kind === kind)),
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

describe("createSqliteImageAssetsRepository", () => {
  it("lists image folders through SQLite using the existing public folder shape", async () => {
    const database = createDatabase([
      {
        id: "image:C:\\Materials\\Maps",
        kind: "image",
        path: "C:\\Materials\\Maps",
        addedAt: "2026-06-12T00:00:00.000Z",
        updatedAt: "2026-06-13T00:00:00.000Z"
      }
    ]);
    const repository = createSqliteImageAssetsRepository(database);

    await expect(repository.listFolders()).resolves.toEqual([
      {
        id: "C:\\Materials\\Maps",
        path: "C:\\Materials\\Maps",
        addedAt: "2026-06-12T00:00:00.000Z"
      }
    ]);
  });

  it("adds an image folder through SQLite", async () => {
    const database = createDatabase();
    const repository = createSqliteImageAssetsRepository(database, undefined, () => "2026-06-14T00:00:00.000Z");

    await expect(repository.addFolder("C:\\Materials\\Maps")).resolves.toEqual({
      id: "C:\\Materials\\Maps",
      path: "C:\\Materials\\Maps",
      addedAt: "2026-06-14T00:00:00.000Z"
    });
    expect(database.upsertAssetFolder).toHaveBeenCalledWith({
      kind: "image",
      path: "C:\\Materials\\Maps",
      addedAt: "2026-06-14T00:00:00.000Z",
      updatedAt: "2026-06-14T00:00:00.000Z"
    });
  });

  it("reads images from SQLite assets without scanning folders", async () => {
    const database = createDatabase();
    vi.mocked(database.listAssets).mockResolvedValue([sampleImage()]);
    const adapter = {
      selectImageFolder: vi.fn().mockResolvedValue(null),
      scanImageFolder: vi.fn().mockResolvedValue([]),
      copyImageToClipboard: vi.fn().mockResolvedValue(undefined),
      imagePathToPreviewUrl: vi.fn((filePath: string) => filePath)
    };
    const repository = createSqliteImageAssetsRepository(database, adapter);

    await expect(repository.listImages()).resolves.toEqual([sampleImage()]);

    expect(database.listAssets).toHaveBeenCalledWith("image");
    expect(adapter.scanImageFolder).not.toHaveBeenCalled();
    expect(database.replaceAssets).not.toHaveBeenCalled();
  });

  it("stores scan results in the assets table when images are reloaded", async () => {
    const database = createDatabase([
      {
        id: "image:C:\\Materials\\Maps",
        kind: "image",
        path: "C:\\Materials\\Maps",
        addedAt: "2026-06-12T00:00:00.000Z",
        updatedAt: "2026-06-12T00:00:00.000Z"
      }
    ]);
    const adapter = {
      selectImageFolder: vi.fn().mockResolvedValue(null),
      scanImageFolder: vi.fn().mockResolvedValue([sampleImage()]),
      copyImageToClipboard: vi.fn().mockResolvedValue(undefined),
      imagePathToPreviewUrl: vi.fn((filePath: string) => filePath)
    };
    const repository = createSqliteImageAssetsRepository(database, adapter);

    await expect(repository.reloadImages()).resolves.toEqual([sampleImage()]);

    expect(adapter.scanImageFolder).toHaveBeenCalledWith("C:\\Materials\\Maps");
    expect(database.replaceAssets).toHaveBeenCalledWith("image", [sampleImage()]);
  });

  it("reloads only specified image folders and keeps assets from other folders", async () => {
    const bioImage = sampleImage({
      id: "C:\\BioImages\\new-cell.jpg",
      fileName: "new-cell.jpg",
      filePath: "C:\\BioImages\\new-cell.jpg",
      parentPath: "C:\\BioImages",
      parentFolderName: "BioImages",
      modifiedAt: "2026-06-15T00:00:00.000Z"
    });
    const oldBioImage = sampleImage({
      id: "C:\\BioImages\\old-cell.jpg",
      fileName: "old-cell.jpg",
      filePath: "C:\\BioImages\\old-cell.jpg",
      parentPath: "C:\\BioImages",
      parentFolderName: "BioImages",
      modifiedAt: "2026-06-10T00:00:00.000Z"
    });
    const commonImage = sampleImage({
      id: "C:\\CommonImages\\map.jpg",
      fileName: "map.jpg",
      filePath: "C:\\CommonImages\\map.jpg",
      parentPath: "C:\\CommonImages",
      parentFolderName: "CommonImages",
      modifiedAt: "2026-06-12T00:00:00.000Z"
    });
    const database = createDatabase([
      {
        id: "image:C:\\BioImages",
        kind: "image",
        path: "C:\\BioImages",
        addedAt: "2026-06-12T00:00:00.000Z",
        updatedAt: "2026-06-12T00:00:00.000Z"
      },
      {
        id: "image:C:\\CommonImages",
        kind: "image",
        path: "C:\\CommonImages",
        addedAt: "2026-06-12T00:00:00.000Z",
        updatedAt: "2026-06-12T00:00:00.000Z"
      }
    ]);
    vi.mocked(database.listAssets).mockResolvedValue([oldBioImage, commonImage]);
    const adapter = {
      selectImageFolder: vi.fn().mockResolvedValue(null),
      scanImageFolder: vi.fn().mockResolvedValue([bioImage]),
      copyImageToClipboard: vi.fn().mockResolvedValue(undefined),
      imagePathToPreviewUrl: vi.fn((filePath: string) => filePath)
    };
    const repository = createSqliteImageAssetsRepository(database, adapter);

    await expect(repository.reloadImages(["C:\\BioImages"])).resolves.toEqual([bioImage, commonImage]);

    expect(adapter.scanImageFolder).toHaveBeenCalledTimes(1);
    expect(adapter.scanImageFolder).toHaveBeenCalledWith("C:\\BioImages");
    expect(database.replaceAssets).toHaveBeenCalledWith("image", [bioImage, commonImage]);
  });
});
