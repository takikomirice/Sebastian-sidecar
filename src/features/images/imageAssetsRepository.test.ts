import { describe, expect, it, vi } from "vitest";
import type { ImageAsset } from "../../types/image";
import { createLocalStorageImageAssetsRepository } from "./imageAssetsRepository";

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

const sampleImage = (overrides: Partial<ImageAsset> = {}): ImageAsset => ({
  id: "C:\\Materials\\Maps\\edo-map.jpg",
  fileName: "edo-map.jpg",
  filePath: "C:\\Materials\\Maps\\edo-map.jpg",
  parentPath: "C:\\Materials\\Maps",
  parentFolderName: "Maps",
  extension: ".jpg",
  modifiedAt: "2026-06-10T00:00:00.000Z",
  kind: "image",
  ...overrides
});

describe("imageAssetsRepository", () => {
  it("returns an empty folder list when localStorage is empty", async () => {
    const repository = createLocalStorageImageAssetsRepository(createMemoryStorage());

    await expect(repository.listFolders()).resolves.toEqual([]);
  });

  it("adds and persists an image folder", async () => {
    const storage = createMemoryStorage();
    const repository = createLocalStorageImageAssetsRepository(storage, undefined, () => "2026-06-12T00:00:00.000Z");

    await repository.addFolder("C:\\Materials\\Maps");

    const reloadedRepository = createLocalStorageImageAssetsRepository(storage);
    await expect(reloadedRepository.listFolders()).resolves.toEqual([
      {
        id: "C:\\Materials\\Maps",
        path: "C:\\Materials\\Maps",
        addedAt: "2026-06-12T00:00:00.000Z"
      }
    ]);
  });

  it("does not duplicate an existing folder path", async () => {
    const repository = createLocalStorageImageAssetsRepository(createMemoryStorage());

    await repository.addFolder("C:\\Materials\\Maps");
    await repository.addFolder("C:\\Materials\\Maps");

    await expect(repository.listFolders()).resolves.toHaveLength(1);
  });

  it("selects a folder through the adapter and stores it", async () => {
    const adapter = {
      selectImageFolder: vi.fn().mockResolvedValue("C:\\Materials\\Maps"),
      scanImageFolder: vi.fn().mockResolvedValue([]),
      copyImageToClipboard: vi.fn().mockResolvedValue(undefined),
      imagePathToPreviewUrl: vi.fn((filePath: string) => filePath)
    };
    const repository = createLocalStorageImageAssetsRepository(createMemoryStorage(), adapter);

    await expect(repository.selectAndAddFolder()).resolves.toEqual({
      id: "C:\\Materials\\Maps",
      path: "C:\\Materials\\Maps",
      addedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/)
    });
    await expect(repository.listFolders()).resolves.toHaveLength(1);
  });

  it("returns null when folder selection is cancelled", async () => {
    const adapter = {
      selectImageFolder: vi.fn().mockResolvedValue(null),
      scanImageFolder: vi.fn().mockResolvedValue([]),
      copyImageToClipboard: vi.fn().mockResolvedValue(undefined),
      imagePathToPreviewUrl: vi.fn((filePath: string) => filePath)
    };
    const repository = createLocalStorageImageAssetsRepository(createMemoryStorage(), adapter);

    await expect(repository.selectAndAddFolder()).resolves.toBeNull();
    await expect(repository.listFolders()).resolves.toEqual([]);
  });

  it("scans every registered folder through the adapter", async () => {
    const adapter = {
      selectImageFolder: vi.fn().mockResolvedValue(null),
      scanImageFolder: vi
        .fn()
        .mockResolvedValueOnce([sampleImage({ id: "one" })])
        .mockResolvedValueOnce([sampleImage({ id: "two", filePath: "C:\\Materials\\Photos\\two.png" })]),
      copyImageToClipboard: vi.fn().mockResolvedValue(undefined),
      imagePathToPreviewUrl: vi.fn((filePath: string) => filePath)
    };
    const repository = createLocalStorageImageAssetsRepository(createMemoryStorage(), adapter);

    await repository.addFolder("C:\\Materials\\Maps");
    await repository.addFolder("C:\\Materials\\Photos");

    await expect(repository.listImages()).resolves.toMatchObject([{ id: "one" }, { id: "two" }]);
    expect(adapter.scanImageFolder).toHaveBeenCalledWith("C:\\Materials\\Maps");
    expect(adapter.scanImageFolder).toHaveBeenCalledWith("C:\\Materials\\Photos");
  });

  it("copies an image through the adapter", async () => {
    const adapter = {
      selectImageFolder: vi.fn().mockResolvedValue(null),
      scanImageFolder: vi.fn().mockResolvedValue([]),
      copyImageToClipboard: vi.fn().mockResolvedValue(undefined),
      imagePathToPreviewUrl: vi.fn((filePath: string) => filePath)
    };
    const repository = createLocalStorageImageAssetsRepository(createMemoryStorage(), adapter);

    await repository.copyImageToClipboard("C:\\Materials\\Maps\\edo-map.jpg");

    expect(adapter.copyImageToClipboard).toHaveBeenCalledWith("C:\\Materials\\Maps\\edo-map.jpg");
  });
});
