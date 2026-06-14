import { createTauriImageFileSystemAdapter, type ImageFileSystemAdapter } from "../../adapters/image/imageFileSystemAdapter";
import type { ImageAsset, ImageFolder } from "../../types/image";
import type { AssetForStorage, SebastianSqliteDatabase, SqliteAssetFolder } from "../storage/sqliteDatabase";

const STORAGE_KEY = "sebastian.imageFolders.v0";

const isStoredImageFolderArray = (value: unknown): value is ImageFolder[] =>
  Array.isArray(value) &&
  value.every(
    (folder) =>
      typeof folder === "object" &&
      folder !== null &&
      typeof (folder as ImageFolder).id === "string" &&
      typeof (folder as ImageFolder).path === "string" &&
      typeof (folder as ImageFolder).addedAt === "string"
  );

export type ImageAssetsRepository = {
  listFolders: () => Promise<ImageFolder[]>;
  addFolder: (folderPath: string) => Promise<ImageFolder>;
  selectAndAddFolder: () => Promise<ImageFolder | null>;
  listImages: () => Promise<ImageAsset[]>;
  reloadImages: (folderPaths?: string[]) => Promise<ImageAsset[]>;
  copyImageToClipboard: (filePath: string) => Promise<void>;
  imagePathToPreviewUrl: (filePath: string) => string;
};

const parseFolders = (raw: string | null): ImageFolder[] => {
  if (!raw) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!isStoredImageFolderArray(parsed)) {
      console.warn("Stored image folders data is not valid. Falling back to an empty list.");
      return [];
    }

    return parsed;
  } catch (error) {
    console.warn("Stored image folders data is corrupted. Falling back to an empty list.", error);
    return [];
  }
};

const fromSqliteAssetFolder = (folder: SqliteAssetFolder): ImageFolder => ({
  id: folder.path,
  path: folder.path,
  addedAt: folder.addedAt
});

const sortImages = (images: ImageAsset[]): ImageAsset[] =>
  [...images].sort((left, right) => {
    const modifiedAtComparison = right.modifiedAt.localeCompare(left.modifiedAt);

    if (modifiedAtComparison !== 0) {
      return modifiedAtComparison;
    }

    return left.fileName.localeCompare(right.fileName, "ja-JP");
  });

const toImageAsset = (asset: AssetForStorage): ImageAsset => ({
  ...asset,
  kind: "image"
});

const normalizePathForComparison = (path: string): string =>
  path.replace(/\//g, "\\").replace(/\\+$/, "").toLocaleLowerCase("ja-JP");

const isPathInsideFolder = (filePath: string, folderPath: string): boolean => {
  const normalizedFilePath = normalizePathForComparison(filePath);
  const normalizedFolderPath = normalizePathForComparison(folderPath);

  return normalizedFilePath === normalizedFolderPath || normalizedFilePath.startsWith(`${normalizedFolderPath}\\`);
};

const replaceAssetsForFolders = (
  existingAssets: AssetForStorage[],
  folderPaths: string[],
  scannedAssets: ImageAsset[]
): ImageAsset[] =>
  sortImages([
    ...existingAssets
      .filter((asset) => !folderPaths.some((folderPath) => isPathInsideFolder(asset.filePath, folderPath)))
      .map(toImageAsset),
    ...scannedAssets
  ]);

export const createLocalStorageImageAssetsRepository = (
  storage: Storage = window.localStorage,
  adapter: ImageFileSystemAdapter = createTauriImageFileSystemAdapter(),
  now: () => string = () => new Date().toISOString()
): ImageAssetsRepository => {
  const readFolders = (): ImageFolder[] => parseFolders(storage.getItem(STORAGE_KEY));

  const writeFolders = (folders: ImageFolder[]): void => {
    storage.setItem(STORAGE_KEY, JSON.stringify(folders));
  };

  const addFolder = async (folderPath: string): Promise<ImageFolder> => {
    const folders = readFolders();
    const existingFolder = folders.find((folder) => folder.path === folderPath);

    if (existingFolder) {
      return existingFolder;
    }

    const folder = {
      id: folderPath,
      path: folderPath,
      addedAt: now()
    };
    writeFolders([...folders, folder]);
    return folder;
  };

  const listImages = async (folderPaths?: string[]): Promise<ImageAsset[]> => {
    const pathsToScan = folderPaths ?? readFolders().map((folder) => folder.path);
    const imagesByFolder = await Promise.all(pathsToScan.map((folderPath) => adapter.scanImageFolder(folderPath)));
    return imagesByFolder.flat();
  };

  return {
    async listFolders() {
      return readFolders();
    },
    addFolder,
    async selectAndAddFolder() {
      const folderPath = await adapter.selectImageFolder();

      if (!folderPath) {
        return null;
      }

      return addFolder(folderPath);
    },
    listImages,
    reloadImages: listImages,
    copyImageToClipboard(filePath) {
      return adapter.copyImageToClipboard(filePath);
    },
    imagePathToPreviewUrl(filePath) {
      return adapter.imagePathToPreviewUrl(filePath);
    }
  };
};

export const createSqliteImageAssetsRepository = (
  database: SebastianSqliteDatabase,
  adapter: ImageFileSystemAdapter = createTauriImageFileSystemAdapter(),
  now: () => string = () => new Date().toISOString()
): ImageAssetsRepository => {
  const listFolders = async (): Promise<ImageFolder[]> =>
    (await database.listAssetFolders("image")).map(fromSqliteAssetFolder);

  const listImages = async (): Promise<ImageAsset[]> => sortImages((await database.listAssets("image")).map(toImageAsset));

  const scanImageFolderSafely = async (folderPath: string): Promise<ImageAsset[]> => {
    try {
      return await adapter.scanImageFolder(folderPath);
    } catch (error) {
      console.warn("Failed to scan image folder. Skipping it.", folderPath, error);
      return [];
    }
  };

  const scanAndReplaceFolderAssets = async (folderPath: string): Promise<ImageAsset[]> => {
    const [existingAssets, scannedAssets] = await Promise.all([
      database.listAssets("image"),
      scanImageFolderSafely(folderPath)
    ]);
    const nextAssets = replaceAssetsForFolders(existingAssets, [folderPath], scannedAssets);
    await database.replaceAssets("image", nextAssets);
    return nextAssets;
  };

  const reloadImages = async (folderPaths?: string[]): Promise<ImageAsset[]> => {
    const pathsToScan = folderPaths ?? (await listFolders()).map((folder) => folder.path);
    const imagesByFolder = await Promise.all(pathsToScan.map((folderPath) => scanImageFolderSafely(folderPath)));
    const images = sortImages(imagesByFolder.flat());

    if (folderPaths) {
      const existingAssets = await database.listAssets("image");
      const nextAssets = replaceAssetsForFolders(existingAssets, pathsToScan, images);
      await database.replaceAssets("image", nextAssets);
      return nextAssets;
    }

    await database.replaceAssets("image", images);
    return images;
  };

  const addFolder = async (folderPath: string): Promise<ImageFolder> => {
    const folders = await listFolders();
    const existingFolder = folders.find((folder) => folder.path === folderPath);

    if (existingFolder) {
      return existingFolder;
    }

    const savedAt = now();
    await database.upsertAssetFolder({
      kind: "image",
      path: folderPath,
      addedAt: savedAt,
      updatedAt: savedAt
    });
    await scanAndReplaceFolderAssets(folderPath);

    return {
      id: folderPath,
      path: folderPath,
      addedAt: savedAt
    };
  };

  return {
    listFolders,
    addFolder,
    async selectAndAddFolder() {
      const folderPath = await adapter.selectImageFolder();

      if (!folderPath) {
        return null;
      }

      return addFolder(folderPath);
    },
    listImages,
    reloadImages,
    copyImageToClipboard(filePath) {
      return adapter.copyImageToClipboard(filePath);
    },
    imagePathToPreviewUrl(filePath) {
      return adapter.imagePathToPreviewUrl(filePath);
    }
  };
};
