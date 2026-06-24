import type { BrowseableAsset } from "./fileBrowse";

export const ASSET_SORT_OPTIONS = [
  { value: "nameAsc", label: "名前 昇順" },
  { value: "nameDesc", label: "名前 降順" },
  { value: "modifiedDesc", label: "更新日時 新しい順" },
  { value: "modifiedAsc", label: "更新日時 古い順" },
  { value: "folderAsc", label: "フォルダ順" }
] as const;

export type AssetSortMode = (typeof ASSET_SORT_OPTIONS)[number]["value"];

export type AssetSortModeStorage = Pick<Storage, "getItem" | "setItem">;

export const DEFAULT_ASSET_SORT_MODE: AssetSortMode = "nameAsc";
export const ASSET_SORT_STORAGE_KEY = "sebastian.asset.sortMode";

const naturalCompare = (left: string, right: string): number =>
  left.localeCompare(right, "ja-JP", { numeric: true, sensitivity: "base" });

const compareFilePathAsc = (left: BrowseableAsset, right: BrowseableAsset): number =>
  naturalCompare(left.filePath, right.filePath);

const compareFileNameAsc = (left: BrowseableAsset, right: BrowseableAsset): number => {
  const fileNameComparison = naturalCompare(left.fileName, right.fileName);

  return fileNameComparison !== 0 ? fileNameComparison : compareFilePathAsc(left, right);
};

const compareFileNameDesc = (left: BrowseableAsset, right: BrowseableAsset): number => {
  const fileNameComparison = naturalCompare(right.fileName, left.fileName);

  return fileNameComparison !== 0 ? fileNameComparison : compareFilePathAsc(left, right);
};

const compareModifiedDesc = (left: BrowseableAsset, right: BrowseableAsset): number => {
  const modifiedAtComparison = right.modifiedAt.localeCompare(left.modifiedAt);

  return modifiedAtComparison !== 0 ? modifiedAtComparison : compareFileNameAsc(left, right);
};

const compareModifiedAsc = (left: BrowseableAsset, right: BrowseableAsset): number => {
  const modifiedAtComparison = left.modifiedAt.localeCompare(right.modifiedAt);

  return modifiedAtComparison !== 0 ? modifiedAtComparison : compareFileNameAsc(left, right);
};

const compareFolderAsc = (left: BrowseableAsset, right: BrowseableAsset): number => {
  const folderComparison = naturalCompare(left.parentPath, right.parentPath);

  return folderComparison !== 0 ? folderComparison : compareFileNameAsc(left, right);
};

export const isAssetSortMode = (value: string | null | undefined): value is AssetSortMode =>
  ASSET_SORT_OPTIONS.some((option) => option.value === value);

export const normalizeAssetSortMode = (value: string | null | undefined): AssetSortMode =>
  isAssetSortMode(value) ? value : DEFAULT_ASSET_SORT_MODE;

export const sortAssets = <Asset extends BrowseableAsset>(
  assets: Asset[],
  sortMode: AssetSortMode = DEFAULT_ASSET_SORT_MODE
): Asset[] => {
  const compareAssets =
    sortMode === "nameDesc"
      ? compareFileNameDesc
      : sortMode === "modifiedDesc"
        ? compareModifiedDesc
        : sortMode === "modifiedAsc"
          ? compareModifiedAsc
          : sortMode === "folderAsc"
            ? compareFolderAsc
            : compareFileNameAsc;

  return [...assets].sort(compareAssets);
};

const getBrowserStorage = (): AssetSortModeStorage | null => {
  if (typeof window === "undefined") {
    return null;
  }

  return window.localStorage;
};

export const saveAssetSortMode = (
  sortMode: AssetSortMode,
  storage: AssetSortModeStorage | null = getBrowserStorage()
): void => {
  if (!storage) {
    return;
  }

  try {
    storage.setItem(ASSET_SORT_STORAGE_KEY, sortMode);
  } catch (error) {
    console.warn("Failed to save asset sort mode.", error);
  }
};

export const getInitialAssetSortMode = (
  storage: AssetSortModeStorage | null = getBrowserStorage()
): AssetSortMode => {
  if (!storage) {
    return DEFAULT_ASSET_SORT_MODE;
  }

  try {
    const storedSortMode = storage.getItem(ASSET_SORT_STORAGE_KEY);
    const normalizedSortMode = normalizeAssetSortMode(storedSortMode);

    if (storedSortMode !== null && storedSortMode !== normalizedSortMode) {
      saveAssetSortMode(DEFAULT_ASSET_SORT_MODE, storage);
    }

    return normalizedSortMode;
  } catch (error) {
    console.warn("Failed to read asset sort mode.", error);
    return DEFAULT_ASSET_SORT_MODE;
  }
};
