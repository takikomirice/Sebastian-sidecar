import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTauriSqliteDatabase, type DocumentText } from "./sqliteDatabase";

const tauriCoreMock = vi.hoisted(() => ({
  invoke: vi.fn(),
  isTauri: vi.fn()
}));

vi.mock("@tauri-apps/api/core", () => tauriCoreMock);

const sampleDocumentText = (overrides: Partial<DocumentText> = {}): DocumentText => ({
  assetId: "C:\\Docs\\lesson.docx",
  filePath: "C:\\Docs\\lesson.docx",
  extractedText: "本文",
  extractedAt: "2026-06-14T01:00:00.000Z",
  sourceModifiedAt: "2026-06-14T00:00:00.000Z",
  sourceSize: 128,
  status: "ready",
  errorMessage: null,
  ...overrides
});

describe("createTauriSqliteDatabase document text API", () => {
  beforeEach(() => {
    tauriCoreMock.invoke.mockReset();
    tauriCoreMock.isTauri.mockReset();
  });

  it("gets a stored document text by file path", async () => {
    tauriCoreMock.invoke.mockResolvedValue(sampleDocumentText());
    const database = createTauriSqliteDatabase(() => "2026-06-14T02:00:00.000Z");

    await expect(database.getDocumentText("C:\\Docs\\lesson.docx")).resolves.toEqual(sampleDocumentText());

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_get_document_text", {
      filePath: "C:\\Docs\\lesson.docx"
    });
  });

  it("lists stored document texts", async () => {
    tauriCoreMock.invoke.mockResolvedValue([sampleDocumentText()]);
    const database = createTauriSqliteDatabase();

    await expect(database.listDocumentTexts()).resolves.toEqual([sampleDocumentText()]);

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_list_document_texts");
  });

  it("asks Tauri to extract one document text with the current timestamp", async () => {
    tauriCoreMock.invoke.mockResolvedValue(sampleDocumentText());
    const database = createTauriSqliteDatabase(() => "2026-06-14T02:00:00.000Z");

    await database.extractDocumentText({
      id: "C:\\Docs\\lesson.docx",
      filePath: "C:\\Docs\\lesson.docx",
      fileName: "lesson.docx",
      parentPath: "C:\\Docs",
      parentFolderName: "Docs",
      extension: ".docx",
      modifiedAt: "2026-06-14T00:00:00.000Z",
      size: 128
    });

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_extract_document_text", {
      asset: {
        id: "C:\\Docs\\lesson.docx",
        filePath: "C:\\Docs\\lesson.docx",
        fileName: "lesson.docx",
        parentPath: "C:\\Docs",
        parentFolderName: "Docs",
        extension: ".docx",
        modifiedAt: "2026-06-14T00:00:00.000Z",
        size: 128
      },
      extractedAt: "2026-06-14T02:00:00.000Z"
    });
  });

  it("asks Tauri to refresh every document text with the current timestamp", async () => {
    tauriCoreMock.invoke.mockResolvedValue([sampleDocumentText()]);
    const database = createTauriSqliteDatabase(() => "2026-06-14T02:00:00.000Z");
    const asset = {
      id: "C:\\Docs\\lesson.docx",
      filePath: "C:\\Docs\\lesson.docx",
      fileName: "lesson.docx",
      parentPath: "C:\\Docs",
      parentFolderName: "Docs",
      extension: ".docx",
      modifiedAt: "2026-06-14T00:00:00.000Z",
      size: 128
    };

    await database.refreshDocumentTexts([asset]);

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_refresh_document_texts", {
      assets: [asset],
      extractedAt: "2026-06-14T02:00:00.000Z"
    });
  });

  it("asks Tauri to refresh document texts only for specified folders", async () => {
    tauriCoreMock.invoke.mockResolvedValue([sampleDocumentText()]);
    const database = createTauriSqliteDatabase(() => "2026-06-14T02:00:00.000Z");
    const asset = {
      id: "C:\\BioDocs\\lesson.docx",
      filePath: "C:\\BioDocs\\lesson.docx",
      fileName: "lesson.docx",
      parentPath: "C:\\BioDocs",
      parentFolderName: "BioDocs",
      extension: ".docx",
      modifiedAt: "2026-06-14T00:00:00.000Z",
      size: 128
    };

    await database.refreshDocumentTextsForFolders(["C:\\BioDocs"], [asset]);

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_refresh_document_texts_for_folders", {
      folderPaths: ["C:\\BioDocs"],
      assets: [asset],
      extractedAt: "2026-06-14T02:00:00.000Z"
    });
  });
});
