import { createTauriImageFileSystemAdapter, type ImageFileSystemAdapter } from "../../adapters/image/imageFileSystemAdapter";
import type { ImageAsset, ImageFolder } from "../../types/image";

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
    async listImages() {
      const folders = readFolders();
      const imagesByFolder = await Promise.all(folders.map((folder) => adapter.scanImageFolder(folder.path)));
      return imagesByFolder.flat();
    },
    copyImageToClipboard(filePath) {
      return adapter.copyImageToClipboard(filePath);
    },
    imagePathToPreviewUrl(filePath) {
      return adapter.imagePathToPreviewUrl(filePath);
    }
  };
};
