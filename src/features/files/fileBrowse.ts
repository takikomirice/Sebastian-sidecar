export type BrowseableAsset = {
  fileName: string;
  filePath: string;
  parentPath: string;
  parentFolderName: string;
  modifiedAt: string;
};

export type AssetBrowseFolder = {
  path: string;
  name: string;
  fileCount: number;
};

const normalizePath = (path: string): string => path.replace(/\//g, "\\").replace(/\\+$/, "");

const normalizePathForLookup = (path: string): string => normalizePath(path).toLocaleLowerCase("ja-JP");

const isPathInsideFolder = (filePath: string, folderPath: string): boolean => {
  const normalizedFilePath = normalizePathForLookup(filePath);
  const normalizedFolderPath = normalizePathForLookup(folderPath);

  return normalizedFilePath === normalizedFolderPath || normalizedFilePath.startsWith(`${normalizedFolderPath}\\`);
};

const getFolderNameFromPath = (folderPath: string): string => {
  const folderName = normalizePath(folderPath).split("\\").filter(Boolean).pop();

  return folderName ?? "フォルダなし";
};

export const createAssetBrowseFolders = <Asset extends BrowseableAsset>(assets: Asset[]): AssetBrowseFolder[] => {
  const folderCounts = new Map<string, AssetBrowseFolder>();

  for (const asset of assets) {
    const path = normalizePath(asset.parentPath);

    if (!path) {
      continue;
    }

    const existingFolder = folderCounts.get(normalizePathForLookup(path));
    const name = asset.parentFolderName.trim() || getFolderNameFromPath(path);

    if (existingFolder) {
      existingFolder.fileCount += 1;
      continue;
    }

    folderCounts.set(normalizePathForLookup(path), { path, name, fileCount: 1 });
  }

  return Array.from(folderCounts.values()).sort((left, right) => {
    const nameComparison = left.name.localeCompare(right.name, "ja-JP");

    if (nameComparison !== 0) {
      return nameComparison;
    }

    return left.path.localeCompare(right.path, "ja-JP");
  });
};

export const filterAssetsByBrowseFolder = <Asset extends BrowseableAsset>(
  assets: Asset[],
  folderPath: string | null
): Asset[] => {
  if (!folderPath) {
    return assets;
  }

  return assets.filter((asset) => isPathInsideFolder(asset.filePath, folderPath));
};

export const sortBrowseAssets = <Asset extends BrowseableAsset>(assets: Asset[]): Asset[] =>
  [...assets].sort((left, right) => {
    const modifiedAtComparison = right.modifiedAt.localeCompare(left.modifiedAt);

    if (modifiedAtComparison !== 0) {
      return modifiedAtComparison;
    }

    return left.fileName.localeCompare(right.fileName, "ja-JP");
  });

export const getPagedBrowseAssets = <Asset extends BrowseableAsset>(assets: Asset[], limit: number): Asset[] =>
  sortBrowseAssets(assets).slice(0, Math.max(0, limit));
