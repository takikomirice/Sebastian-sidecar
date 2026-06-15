import { describe, expect, it, vi } from "vitest";
import type { DocumentFileSystemAdapter } from "../../adapters/document/documentFileSystemAdapter";
import type { DocumentAsset } from "./documentTypes";
import { createLocalStorageDocumentRepository } from "./documentRepository";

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

const sampleDocument = (overrides: Partial<DocumentAsset> = {}): DocumentAsset => ({
  id: "C:\\Materials\\Biology\\photosynthesis.pdf",
  fileName: "photosynthesis.pdf",
  filePath: "C:\\Materials\\Biology\\photosynthesis.pdf",
  parentPath: "C:\\Materials\\Biology",
  parentFolderName: "Biology",
  extension: ".pdf",
  modifiedAt: "2026-06-12T00:00:00.000Z",
  kind: "document",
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

describe("documentRepository", () => {
  it("returns an empty folder list when localStorage is empty", async () => {
    const repository = createLocalStorageDocumentRepository(createMemoryStorage());

    await expect(repository.listFolders()).resolves.toEqual([]);
  });

  it("adds and persists a document folder", async () => {
    const storage = createMemoryStorage();
    const repository = createLocalStorageDocumentRepository(storage, undefined, () => "2026-06-12T00:00:00.000Z");

    await repository.addFolder("C:\\Materials\\Lessons");

    const reloadedRepository = createLocalStorageDocumentRepository(storage);
    await expect(reloadedRepository.listFolders()).resolves.toEqual([
      {
        id: "C:\\Materials\\Lessons",
        path: "C:\\Materials\\Lessons",
        addedAt: "2026-06-12T00:00:00.000Z"
      }
    ]);
  });

  it("does not duplicate an existing folder path", async () => {
    const repository = createLocalStorageDocumentRepository(createMemoryStorage());

    await repository.addFolder("C:\\Materials\\Lessons");
    await repository.addFolder("C:\\Materials\\Lessons");

    await expect(repository.listFolders()).resolves.toHaveLength(1);
  });

  it("selects a folder through the adapter and stores it", async () => {
    const adapter = createAdapter({
      selectDocumentFolder: vi.fn().mockResolvedValue("C:\\Materials\\Lessons")
    });
    const repository = createLocalStorageDocumentRepository(createMemoryStorage(), adapter);

    await expect(repository.selectAndAddFolder()).resolves.toEqual({
      id: "C:\\Materials\\Lessons",
      path: "C:\\Materials\\Lessons",
      addedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/)
    });
    await expect(repository.listFolders()).resolves.toHaveLength(1);
  });

  it("returns null when folder selection is cancelled", async () => {
    const adapter = createAdapter({
      selectDocumentFolder: vi.fn().mockResolvedValue(null),
      scanDocumentFolder: vi.fn().mockResolvedValue([])
    });
    const repository = createLocalStorageDocumentRepository(createMemoryStorage(), adapter);

    await expect(repository.selectAndAddFolder()).resolves.toBeNull();
    await expect(repository.listFolders()).resolves.toEqual([]);
  });

  it("scans every registered folder through the adapter", async () => {
    const adapter = createAdapter({
      selectDocumentFolder: vi.fn().mockResolvedValue(null),
      scanDocumentFolder: vi
        .fn()
        .mockResolvedValueOnce([sampleDocument({ id: "one" })])
        .mockResolvedValueOnce([sampleDocument({ id: "two", filePath: "C:\\Materials\\Lessons\\two.docx" })])
    });
    const repository = createLocalStorageDocumentRepository(createMemoryStorage(), adapter);

    await repository.addFolder("C:\\Materials\\Biology");
    await repository.addFolder("C:\\Materials\\Lessons");

    await expect(repository.listDocuments()).resolves.toMatchObject([{ id: "one" }, { id: "two" }]);
    expect(adapter.scanDocumentFolder).toHaveBeenCalledWith("C:\\Materials\\Biology");
    expect(adapter.scanDocumentFolder).toHaveBeenCalledWith("C:\\Materials\\Lessons");
  });

  it("does not reject the document list when one registered folder cannot be scanned", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const adapter = createAdapter({
      selectDocumentFolder: vi.fn().mockResolvedValue(null),
      scanDocumentFolder: vi
        .fn()
        .mockRejectedValueOnce(new Error("folder missing"))
        .mockResolvedValueOnce([sampleDocument({ id: "kept" })])
    });
    const repository = createLocalStorageDocumentRepository(createMemoryStorage(), adapter);

    await repository.addFolder("C:\\Missing");
    await repository.addFolder("C:\\Materials\\Lessons");

    await expect(repository.listDocuments()).resolves.toMatchObject([{ id: "kept" }]);
    expect(warn).toHaveBeenCalledWith(
      "Failed to scan document folder. Skipping it.",
      "C:\\Missing",
      expect.any(Error)
    );
    warn.mockRestore();
  });

  it("opens a document through the adapter", async () => {
    const adapter = createAdapter({
      openDocumentFile: vi.fn().mockResolvedValue(undefined)
    });
    const repository = createLocalStorageDocumentRepository(createMemoryStorage(), adapter);

    await repository.openDocument("C:\\Materials\\Biology\\photosynthesis.pdf");

    expect(adapter.openDocumentFile).toHaveBeenCalledWith("C:\\Materials\\Biology\\photosynthesis.pdf");
  });
});
