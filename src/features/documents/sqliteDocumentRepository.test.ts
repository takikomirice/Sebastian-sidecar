import { describe, expect, it, vi } from "vitest";
import type { SebastianSqliteDatabase } from "../storage/sqliteDatabase";
import { createSqliteDocumentRepository } from "./documentRepository";
import type { DocumentAsset } from "./documentTypes";

const sampleDocument = (overrides: Partial<DocumentAsset> = {}): DocumentAsset => ({
  id: "C:\\Materials\\Biology\\photosynthesis.pdf",
  fileName: "photosynthesis.pdf",
  filePath: "C:\\Materials\\Biology\\photosynthesis.pdf",
  parentPath: "C:\\Materials\\Biology",
  parentFolderName: "Biology",
  extension: ".pdf",
  modifiedAt: "2026-06-12T00:00:00.000Z",
  kind: "document",
  size: 256,
  ...overrides
});

const createDatabase = (folders: Awaited<ReturnType<SebastianSqliteDatabase["listAssetFolders"]>> = []): SebastianSqliteDatabase => ({
  getAppMeta: vi.fn(async () => null),
  setAppMeta: vi.fn(async () => undefined),
  listAssetFolders: vi.fn(async (kind) => folders.filter((folder) => folder.kind === kind)),
  upsertAssetFolder: vi.fn(async () => undefined),
  listAssets: vi.fn(async () => []),
  replaceAssets: vi.fn(async () => undefined),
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
  listMaterialSetPartIds: vi.fn(async () => []),
  addMaterialSetPart: vi.fn(async () => undefined)
});

describe("createSqliteDocumentRepository", () => {
  it("adds a document folder through SQLite", async () => {
    const database = createDatabase();
    const repository = createSqliteDocumentRepository(database, undefined, () => "2026-06-14T00:00:00.000Z");

    await expect(repository.addFolder("C:\\Materials\\Lessons")).resolves.toEqual({
      id: "C:\\Materials\\Lessons",
      path: "C:\\Materials\\Lessons",
      addedAt: "2026-06-14T00:00:00.000Z"
    });
    expect(database.upsertAssetFolder).toHaveBeenCalledWith({
      kind: "document",
      path: "C:\\Materials\\Lessons",
      addedAt: "2026-06-14T00:00:00.000Z",
      updatedAt: "2026-06-14T00:00:00.000Z"
    });
  });

  it("reads documents from SQLite assets without scanning folders", async () => {
    const database = createDatabase();
    vi.mocked(database.listAssets).mockResolvedValue([sampleDocument()]);
    const adapter = {
      selectDocumentFolder: vi.fn().mockResolvedValue(null),
      scanDocumentFolder: vi.fn().mockResolvedValue([]),
      openDocumentFile: vi.fn().mockResolvedValue(undefined)
    };
    const repository = createSqliteDocumentRepository(database, adapter);

    await expect(repository.listDocuments()).resolves.toEqual([sampleDocument()]);

    expect(database.listAssets).toHaveBeenCalledWith("document");
    expect(adapter.scanDocumentFolder).not.toHaveBeenCalled();
    expect(database.replaceAssets).not.toHaveBeenCalled();
  });

  it("stores successful scan results in the assets table when documents are reloaded without rejecting on one missing folder", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const database = createDatabase([
      {
        id: "document:C:\\Missing",
        kind: "document",
        path: "C:\\Missing",
        addedAt: "2026-06-12T00:00:00.000Z",
        updatedAt: "2026-06-12T00:00:00.000Z"
      },
      {
        id: "document:C:\\Materials\\Lessons",
        kind: "document",
        path: "C:\\Materials\\Lessons",
        addedAt: "2026-06-12T00:00:00.000Z",
        updatedAt: "2026-06-12T00:00:00.000Z"
      }
    ]);
    const adapter = {
      selectDocumentFolder: vi.fn().mockResolvedValue(null),
      scanDocumentFolder: vi
        .fn()
        .mockRejectedValueOnce(new Error("folder missing"))
        .mockResolvedValueOnce([sampleDocument()]),
      openDocumentFile: vi.fn().mockResolvedValue(undefined)
    };
    const repository = createSqliteDocumentRepository(database, adapter);

    await expect(repository.reloadDocuments()).resolves.toEqual([sampleDocument()]);

    expect(database.replaceAssets).toHaveBeenCalledWith("document", [sampleDocument()]);
    expect(warn).toHaveBeenCalledWith("Failed to scan document folder. Skipping it.", "C:\\Missing", expect.any(Error));
    warn.mockRestore();
  });

  it("reloads only specified document folders and keeps assets from other folders", async () => {
    const bioDocument = sampleDocument({
      id: "C:\\BioDocs\\new-photosynthesis.pdf",
      fileName: "new-photosynthesis.pdf",
      filePath: "C:\\BioDocs\\new-photosynthesis.pdf",
      parentPath: "C:\\BioDocs",
      parentFolderName: "BioDocs",
      modifiedAt: "2026-06-15T00:00:00.000Z"
    });
    const oldBioDocument = sampleDocument({
      id: "C:\\BioDocs\\old-photosynthesis.pdf",
      fileName: "old-photosynthesis.pdf",
      filePath: "C:\\BioDocs\\old-photosynthesis.pdf",
      parentPath: "C:\\BioDocs",
      parentFolderName: "BioDocs",
      modifiedAt: "2026-06-12T00:00:00.000Z"
    });
    const commonDocument = sampleDocument({
      id: "C:\\CommonDocs\\exam.pdf",
      fileName: "exam.pdf",
      filePath: "C:\\CommonDocs\\exam.pdf",
      parentPath: "C:\\CommonDocs",
      parentFolderName: "CommonDocs",
      modifiedAt: "2026-06-13T00:00:00.000Z"
    });
    const database = createDatabase([
      {
        id: "document:C:\\BioDocs",
        kind: "document",
        path: "C:\\BioDocs",
        addedAt: "2026-06-12T00:00:00.000Z",
        updatedAt: "2026-06-12T00:00:00.000Z"
      },
      {
        id: "document:C:\\CommonDocs",
        kind: "document",
        path: "C:\\CommonDocs",
        addedAt: "2026-06-12T00:00:00.000Z",
        updatedAt: "2026-06-12T00:00:00.000Z"
      }
    ]);
    vi.mocked(database.listAssets).mockResolvedValue([oldBioDocument, commonDocument]);
    const adapter = {
      selectDocumentFolder: vi.fn().mockResolvedValue(null),
      scanDocumentFolder: vi.fn().mockResolvedValue([bioDocument]),
      openDocumentFile: vi.fn().mockResolvedValue(undefined)
    };
    const repository = createSqliteDocumentRepository(database, adapter);

    await expect(repository.reloadDocuments(["C:\\BioDocs"])).resolves.toEqual([bioDocument, commonDocument]);

    expect(adapter.scanDocumentFolder).toHaveBeenCalledTimes(1);
    expect(adapter.scanDocumentFolder).toHaveBeenCalledWith("C:\\BioDocs");
    expect(database.replaceAssets).toHaveBeenCalledWith("document", [bioDocument, commonDocument]);
  });
});
