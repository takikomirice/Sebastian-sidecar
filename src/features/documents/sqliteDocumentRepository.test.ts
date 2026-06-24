import { describe, expect, it, vi } from "vitest";
import type { DocumentFileSystemAdapter } from "../../adapters/document/documentFileSystemAdapter";
import type { DocumentText, SebastianSqliteDatabase } from "../storage/sqliteDatabase";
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
  refreshDocumentTexts: vi.fn(async () => []),
  refreshDocumentTextsForFolders: vi.fn(async () => []),
  getDocumentText: vi.fn(async () => null),
  listDocumentTexts: vi.fn(async () => []),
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

const sampleDocumentText = (overrides: Partial<DocumentText> = {}): DocumentText => ({
  assetId: "C:\\Materials\\Biology\\photosynthesis.docx",
  filePath: "C:\\Materials\\Biology\\photosynthesis.docx",
  extractedText: "光合成の本文",
  extractedAt: "2026-06-14T01:00:00.000Z",
  sourceModifiedAt: "2026-06-12T00:00:00.000Z",
  sourceSize: 256,
  status: "ready",
  errorMessage: null,
  ...overrides
});

const createAdapter = (overrides: Partial<DocumentFileSystemAdapter> = {}): DocumentFileSystemAdapter => ({
  selectDocumentFolder: vi.fn().mockResolvedValue(null),
  scanDocumentFolder: vi.fn().mockResolvedValue([]),
  listDocxImages: vi.fn().mockResolvedValue([]),
  copyDocxImageToClipboard: vi.fn().mockResolvedValue(undefined),
  documentImagePathToPreviewUrl: vi.fn((filePath: string) => `asset://${filePath}`),
  openDocumentFile: vi.fn().mockResolvedValue(undefined),
  ...overrides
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
    const adapter = createAdapter();
    const repository = createSqliteDocumentRepository(database, adapter);

    await expect(repository.listDocuments()).resolves.toEqual([sampleDocument()]);

    expect(database.listAssets).toHaveBeenCalledWith("document");
    expect(adapter.scanDocumentFolder).not.toHaveBeenCalled();
    expect(database.replaceAssets).not.toHaveBeenCalled();
  });

  it("gets stored document text through SQLite without scanning folders", async () => {
    const database = createDatabase();
    vi.mocked(database.getDocumentText).mockResolvedValue(sampleDocumentText());
    const adapter = createAdapter();
    const repository = createSqliteDocumentRepository(database, adapter);

    await expect(repository.getDocumentText("C:\\Materials\\Biology\\photosynthesis.docx")).resolves.toEqual(
      sampleDocumentText()
    );

    expect(database.getDocumentText).toHaveBeenCalledWith("C:\\Materials\\Biology\\photosynthesis.docx");
    expect(adapter.scanDocumentFolder).not.toHaveBeenCalled();
  });

  it("searches docx body text from SQLite document_texts without scanning folders", async () => {
    const docx = sampleDocument({
      id: "C:\\Materials\\Biology\\lesson.docx",
      fileName: "lesson.docx",
      filePath: "C:\\Materials\\Biology\\lesson.docx",
      extension: ".docx"
    });
    const database = createDatabase();
    vi.mocked(database.listAssets).mockResolvedValue([docx]);
    vi.mocked(database.listDocumentTexts).mockResolvedValue([
      sampleDocumentText({
        filePath: "C:\\Materials\\Biology\\lesson.docx",
        extractedText: "細胞呼吸では、グルコースが分解されます。"
      })
    ]);
    const adapter = createAdapter();
    const repository = createSqliteDocumentRepository(database, adapter);

    await expect(repository.search("グルコース")).resolves.toMatchObject([
      {
        fileName: "lesson.docx",
        textSnippet: "細胞呼吸では、グルコースが分解されます。"
      }
    ]);

    expect(database.listAssets).toHaveBeenCalledWith("document");
    expect(database.listDocumentTexts).toHaveBeenCalled();
    expect(adapter.scanDocumentFolder).not.toHaveBeenCalled();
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
    const adapter = createAdapter({
      selectDocumentFolder: vi.fn().mockResolvedValue(null),
      scanDocumentFolder: vi
        .fn()
        .mockRejectedValueOnce(new Error("folder missing"))
        .mockResolvedValueOnce([sampleDocument()])
    });
    const repository = createSqliteDocumentRepository(database, adapter);

    await expect(repository.reloadDocuments()).resolves.toEqual([sampleDocument()]);

    expect(database.replaceAssets).toHaveBeenCalledWith("document", [sampleDocument()]);
    expect(database.refreshDocumentTexts).toHaveBeenCalledWith([sampleDocument()]);
    expect(database.refreshDocumentTextsForFolders).not.toHaveBeenCalled();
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
    const adapter = createAdapter({
      selectDocumentFolder: vi.fn().mockResolvedValue(null),
      scanDocumentFolder: vi.fn().mockResolvedValue([bioDocument])
    });
    const repository = createSqliteDocumentRepository(database, adapter);

    await expect(repository.reloadDocuments(["C:\\BioDocs"])).resolves.toEqual([bioDocument, commonDocument]);

    expect(adapter.scanDocumentFolder).toHaveBeenCalledTimes(1);
    expect(adapter.scanDocumentFolder).toHaveBeenCalledWith("C:\\BioDocs");
    expect(database.replaceAssets).toHaveBeenCalledWith("document", [bioDocument, commonDocument]);
    expect(database.refreshDocumentTextsForFolders).toHaveBeenCalledWith(["C:\\BioDocs"], [bioDocument]);
    expect(database.refreshDocumentTexts).not.toHaveBeenCalled();
  });

  it("keeps existing document texts from other folders when a single folder is reloaded", async () => {
    const bioDocument = sampleDocument({
      id: "C:\\BioDocs\\new-photosynthesis.docx",
      fileName: "new-photosynthesis.docx",
      filePath: "C:\\BioDocs\\new-photosynthesis.docx",
      parentPath: "C:\\BioDocs",
      parentFolderName: "BioDocs",
      extension: ".docx",
      modifiedAt: "2026-06-15T00:00:00.000Z"
    });
    const commonDocument = sampleDocument({
      id: "C:\\CommonDocs\\exam.docx",
      fileName: "exam.docx",
      filePath: "C:\\CommonDocs\\exam.docx",
      parentPath: "C:\\CommonDocs",
      parentFolderName: "CommonDocs",
      extension: ".docx",
      modifiedAt: "2026-06-13T00:00:00.000Z"
    });
    const database = createDatabase();
    vi.mocked(database.listAssets).mockResolvedValue([commonDocument]);
    vi.mocked(database.listDocumentTexts).mockResolvedValue([
      sampleDocumentText({
        assetId: commonDocument.id,
        filePath: commonDocument.filePath,
        extractedText: "対象外フォルダの本文"
      })
    ]);
    const adapter = createAdapter({
      scanDocumentFolder: vi.fn().mockResolvedValue([bioDocument])
    });
    const repository = createSqliteDocumentRepository(database, adapter);

    await expect(repository.reloadDocuments(["C:\\BioDocs"])).resolves.toEqual([bioDocument, commonDocument]);
    await expect(repository.listDocumentTexts()).resolves.toEqual([
      sampleDocumentText({
        assetId: commonDocument.id,
        filePath: commonDocument.filePath,
        extractedText: "対象外フォルダの本文"
      })
    ]);

    expect(database.refreshDocumentTextsForFolders).toHaveBeenCalledWith(["C:\\BioDocs"], [bioDocument]);
    expect(database.listDocumentTexts).toHaveBeenCalledTimes(1);
  });
});
