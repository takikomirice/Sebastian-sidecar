import { describe, expect, it } from "vitest";
import {
  DEFAULT_ASSET_SORT_MODE,
  ASSET_SORT_STORAGE_KEY,
  getInitialAssetSortMode,
  saveAssetSortMode,
  sortAssets,
  type AssetSortModeStorage
} from "./assetSort";
import type { BrowseableAsset } from "./fileBrowse";

type TestAsset = BrowseableAsset & {
  id: string;
};

type TestStorage = AssetSortModeStorage & {
  values: Record<string, string>;
};

const sampleAsset = (overrides: Partial<TestAsset> = {}): TestAsset => ({
  id: "asset",
  fileName: "図1.png",
  filePath: "C:\\教材\\理科\\図1.png",
  parentPath: "C:\\教材\\理科",
  parentFolderName: "理科",
  modifiedAt: "2026-06-12T00:00:00.000Z",
  ...overrides
});

const createTestStorage = (values: Record<string, string> = {}): TestStorage => ({
  values: { ...values },
  getItem(key: string): string | null {
    return Object.prototype.hasOwnProperty.call(this.values, key) ? this.values[key] : null;
  },
  setItem(key: string, value: string): void {
    this.values[key] = value;
  }
});

describe("assetSort", () => {
  it("sorts names ascending with Japanese natural order", () => {
    const sorted = sortAssets([
      sampleAsset({ id: "10", fileName: "図10.png", filePath: "C:\\教材\\理科\\図10.png" }),
      sampleAsset({ id: "1", fileName: "図1.png", filePath: "C:\\教材\\理科\\図1.png" }),
      sampleAsset({ id: "2", fileName: "図2.png", filePath: "C:\\教材\\理科\\図2.png" })
    ]);

    expect(sorted.map((asset) => asset.fileName)).toEqual(["図1.png", "図2.png", "図10.png"]);
  });

  it("sorts names descending by reversing Japanese natural name order", () => {
    const sorted = sortAssets(
      [
        sampleAsset({ id: "1", fileName: "図1.png", filePath: "C:\\教材\\理科\\図1.png" }),
        sampleAsset({ id: "10", fileName: "図10.png", filePath: "C:\\教材\\理科\\図10.png" }),
        sampleAsset({ id: "2", fileName: "図2.png", filePath: "C:\\教材\\理科\\図2.png" })
      ],
      "nameDesc"
    );

    expect(sorted.map((asset) => asset.fileName)).toEqual(["図10.png", "図2.png", "図1.png"]);
  });

  it("sorts newest modified assets first and breaks ties by natural name order", () => {
    const sorted = sortAssets(
      [
        sampleAsset({ id: "old", fileName: "図1.png", modifiedAt: "2026-06-10T00:00:00.000Z" }),
        sampleAsset({ id: "tie-10", fileName: "図10.png", modifiedAt: "2026-06-12T00:00:00.000Z" }),
        sampleAsset({ id: "tie-2", fileName: "図2.png", modifiedAt: "2026-06-12T00:00:00.000Z" })
      ],
      "modifiedDesc"
    );

    expect(sorted.map((asset) => asset.id)).toEqual(["tie-2", "tie-10", "old"]);
  });

  it("sorts oldest modified assets first and breaks ties by natural name order", () => {
    const sorted = sortAssets(
      [
        sampleAsset({ id: "new", fileName: "図1.png", modifiedAt: "2026-06-13T00:00:00.000Z" }),
        sampleAsset({ id: "tie-10", fileName: "図10.png", modifiedAt: "2026-06-12T00:00:00.000Z" }),
        sampleAsset({ id: "tie-2", fileName: "図2.png", modifiedAt: "2026-06-12T00:00:00.000Z" })
      ],
      "modifiedAsc"
    );

    expect(sorted.map((asset) => asset.id)).toEqual(["tie-2", "tie-10", "new"]);
  });

  it("sorts by folder, then file name, then file path", () => {
    const sorted = sortAssets(
      [
        sampleAsset({
          id: "folder-b",
          fileName: "図1.png",
          filePath: "C:\\教材\\理科2\\図1.png",
          parentPath: "C:\\教材\\理科2"
        }),
        sampleAsset({
          id: "folder-a-name-2",
          fileName: "図2.png",
          filePath: "C:\\教材\\理科1\\図2.png",
          parentPath: "C:\\教材\\理科1"
        }),
        sampleAsset({
          id: "folder-a-name-1-path-b",
          fileName: "図1.png",
          filePath: "C:\\教材\\理科1\\B\\図1.png",
          parentPath: "C:\\教材\\理科1"
        }),
        sampleAsset({
          id: "folder-a-name-1-path-a",
          fileName: "図1.png",
          filePath: "C:\\教材\\理科1\\A\\図1.png",
          parentPath: "C:\\教材\\理科1"
        })
      ],
      "folderAsc"
    );

    expect(sorted.map((asset) => asset.id)).toEqual([
      "folder-a-name-1-path-a",
      "folder-a-name-1-path-b",
      "folder-a-name-2",
      "folder-b"
    ]);
  });

  it("stabilizes matching names by file path", () => {
    const sorted = sortAssets([
      sampleAsset({ id: "path-b", fileName: "図1.png", filePath: "C:\\教材\\B\\図1.png" }),
      sampleAsset({ id: "path-a", fileName: "図1.png", filePath: "C:\\教材\\A\\図1.png" })
    ]);

    expect(sorted.map((asset) => asset.id)).toEqual(["path-a", "path-b"]);
  });

  it("does not mutate the source array", () => {
    const assets = [
      sampleAsset({ id: "2", fileName: "図2.png", filePath: "C:\\教材\\理科\\図2.png" }),
      sampleAsset({ id: "1", fileName: "図1.png", filePath: "C:\\教材\\理科\\図1.png" })
    ];

    expect(sortAssets(assets).map((asset) => asset.id)).toEqual(["1", "2"]);
    expect(assets.map((asset) => asset.id)).toEqual(["2", "1"]);
  });

  it("restores valid saved sort modes and falls back to the default for invalid values", () => {
    expect(getInitialAssetSortMode(createTestStorage({ [ASSET_SORT_STORAGE_KEY]: "folderAsc" }))).toBe("folderAsc");

    const storage = createTestStorage({ [ASSET_SORT_STORAGE_KEY]: "modified" });

    expect(getInitialAssetSortMode(storage)).toBe(DEFAULT_ASSET_SORT_MODE);
    expect(storage.values[ASSET_SORT_STORAGE_KEY]).toBe(DEFAULT_ASSET_SORT_MODE);
  });

  it("saves the selected sort mode", () => {
    const storage = createTestStorage();

    saveAssetSortMode("modifiedAsc", storage);

    expect(storage.values[ASSET_SORT_STORAGE_KEY]).toBe("modifiedAsc");
  });
});
