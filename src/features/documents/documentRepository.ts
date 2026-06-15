import {
  createTauriDocumentFileSystemAdapter,
  type DocumentFileSystemAdapter
} from "../../adapters/document/documentFileSystemAdapter";
import type { AssetForStorage, DocumentText, SebastianSqliteDatabase, SqliteAssetFolder } from "../storage/sqliteDatabase";
import { getDocumentSearchResults, type DocumentSearchResult } from "./documentSearch";
import { normalizeDocumentExtension, type DocxImageAsset, type DocumentAsset, type DocumentFolder } from "./documentTypes";

const STORAGE_KEY = "sebastian.documentFolders.v0";

const isStoredDocumentFolderArray = (value: unknown): value is DocumentFolder[] =>
  Array.isArray(value) &&
  value.every(
    (folder) =>
      typeof folder === "object" &&
      folder !== null &&
      typeof (folder as DocumentFolder).id === "string" &&
      typeof (folder as DocumentFolder).path === "string" &&
      typeof (folder as DocumentFolder).addedAt === "string"
  );

export type DocumentRepository = {
  listFolders: () => Promise<DocumentFolder[]>;
  addFolder: (folderPath: string) => Promise<DocumentFolder>;
  selectAndAddFolder: () => Promise<DocumentFolder | null>;
  listDocuments: () => Promise<DocumentAsset[]>;
  reloadDocuments: (folderPaths?: string[]) => Promise<DocumentAsset[]>;
  listDocumentTexts: () => Promise<DocumentText[]>;
  getDocumentText: (filePath: string) => Promise<DocumentText | null>;
  listDocxImages: (filePath: string) => Promise<DocxImageAsset[]>;
  copyDocxImageToClipboard: (filePath: string, mediaPath: string) => Promise<void>;
  documentImagePathToPreviewUrl: (filePath: string) => string;
  search: (query: string) => Promise<DocumentSearchResult[]>;
  openDocument: (filePath: string) => Promise<void>;
};

const parseFolders = (raw: string | null): DocumentFolder[] => {
  if (!raw) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!isStoredDocumentFolderArray(parsed)) {
      console.warn("Stored document folders data is not valid. Falling back to an empty list.");
      return [];
    }

    return parsed;
  } catch (error) {
    console.warn("Stored document folders data is corrupted. Falling back to an empty list.", error);
    return [];
  }
};

const fromSqliteAssetFolder = (folder: SqliteAssetFolder): DocumentFolder => ({
  id: folder.path,
  path: folder.path,
  addedAt: folder.addedAt
});

const sortDocuments = (documents: DocumentAsset[]): DocumentAsset[] =>
  [...documents].sort((left, right) => {
    const modifiedAtComparison = right.modifiedAt.localeCompare(left.modifiedAt);

    if (modifiedAtComparison !== 0) {
      return modifiedAtComparison;
    }

    return left.fileName.localeCompare(right.fileName, "ja-JP");
  });

const toDocumentAsset = (asset: AssetForStorage): DocumentAsset => ({
  ...asset,
  extension: normalizeDocumentExtension(asset.extension),
  kind: "document"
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
  scannedAssets: DocumentAsset[]
): DocumentAsset[] =>
  sortDocuments([
    ...existingAssets
      .filter((asset) => !folderPaths.some((folderPath) => isPathInsideFolder(asset.filePath, folderPath)))
      .map(toDocumentAsset),
    ...scannedAssets
  ]);

export const createLocalStorageDocumentRepository = (
  storage: Storage = window.localStorage,
  adapter: DocumentFileSystemAdapter = createTauriDocumentFileSystemAdapter(),
  now: () => string = () => new Date().toISOString()
): DocumentRepository => {
  const readFolders = (): DocumentFolder[] => parseFolders(storage.getItem(STORAGE_KEY));

  const writeFolders = (folders: DocumentFolder[]): void => {
    storage.setItem(STORAGE_KEY, JSON.stringify(folders));
  };

  const addFolder = async (folderPath: string): Promise<DocumentFolder> => {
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

  const listDocuments = async (folderPaths?: string[]): Promise<DocumentAsset[]> => {
    const pathsToScan = folderPaths ?? readFolders().map((folder) => folder.path);
    const documentsByFolder = await Promise.all(
      pathsToScan.map(async (folderPath) => {
        try {
          return await adapter.scanDocumentFolder(folderPath);
        } catch (error) {
          console.warn("Failed to scan document folder. Skipping it.", folderPath, error);
          return [];
        }
      })
    );

    return sortDocuments(documentsByFolder.flat());
  };

  return {
    async listFolders() {
      return readFolders();
    },
    addFolder,
    async selectAndAddFolder() {
      const folderPath = await adapter.selectDocumentFolder();

      if (!folderPath) {
        return null;
      }

      return addFolder(folderPath);
    },
    listDocuments,
    reloadDocuments: listDocuments,
    async listDocumentTexts() {
      return [];
    },
    async getDocumentText() {
      return null;
    },
    listDocxImages(filePath) {
      return adapter.listDocxImages(filePath);
    },
    copyDocxImageToClipboard(filePath, mediaPath) {
      return adapter.copyDocxImageToClipboard(filePath, mediaPath);
    },
    documentImagePathToPreviewUrl(filePath) {
      return adapter.documentImagePathToPreviewUrl(filePath);
    },
    async search(query) {
      return getDocumentSearchResults(await listDocuments(), query);
    },
    openDocument(filePath) {
      return adapter.openDocumentFile(filePath);
    }
  };
};

export const createSqliteDocumentRepository = (
  database: SebastianSqliteDatabase,
  adapter: DocumentFileSystemAdapter = createTauriDocumentFileSystemAdapter(),
  now: () => string = () => new Date().toISOString()
): DocumentRepository => {
  const listFolders = async (): Promise<DocumentFolder[]> =>
    (await database.listAssetFolders("document")).map(fromSqliteAssetFolder);

  const listDocuments = async (): Promise<DocumentAsset[]> =>
    sortDocuments((await database.listAssets("document")).map(toDocumentAsset));

  const listDocumentTextsSafely = async (): Promise<DocumentText[]> => {
    try {
      return await database.listDocumentTexts();
    } catch (error) {
      console.warn("Failed to load document text index. Falling back to metadata search.", error);
      return [];
    }
  };

  const scanDocumentFolderSafely = async (folderPath: string): Promise<DocumentAsset[]> => {
    try {
      return await adapter.scanDocumentFolder(folderPath);
    } catch (error) {
      console.warn("Failed to scan document folder. Skipping it.", folderPath, error);
      return [];
    }
  };

  const scanAndReplaceFolderAssets = async (folderPath: string): Promise<DocumentAsset[]> => {
    const [existingAssets, scannedAssets] = await Promise.all([
      database.listAssets("document"),
      scanDocumentFolderSafely(folderPath)
    ]);
    const nextAssets = replaceAssetsForFolders(existingAssets, [folderPath], scannedAssets);
    await database.replaceAssets("document", nextAssets);
    await database.refreshDocumentTextsForFolders([folderPath], scannedAssets);
    return nextAssets;
  };

  const reloadDocuments = async (folderPaths?: string[]): Promise<DocumentAsset[]> => {
    const pathsToScan = folderPaths ?? (await listFolders()).map((folder) => folder.path);
    const documentsByFolder = await Promise.all(pathsToScan.map((folderPath) => scanDocumentFolderSafely(folderPath)));
    const documents = sortDocuments(documentsByFolder.flat());

    if (folderPaths) {
      const existingAssets = await database.listAssets("document");
      const nextAssets = replaceAssetsForFolders(existingAssets, pathsToScan, documents);
      await database.replaceAssets("document", nextAssets);
      await database.refreshDocumentTextsForFolders(pathsToScan, documents);
      return nextAssets;
    }

    await database.replaceAssets("document", documents);
    await database.refreshDocumentTexts(documents);
    return documents;
  };

  const addFolder = async (folderPath: string): Promise<DocumentFolder> => {
    const folders = await listFolders();
    const existingFolder = folders.find((folder) => folder.path === folderPath);

    if (existingFolder) {
      return existingFolder;
    }

    const savedAt = now();
    await database.upsertAssetFolder({
      kind: "document",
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
      const folderPath = await adapter.selectDocumentFolder();

      if (!folderPath) {
        return null;
      }

      return addFolder(folderPath);
    },
    listDocuments,
    reloadDocuments,
    listDocumentTexts() {
      return database.listDocumentTexts();
    },
    getDocumentText(filePath) {
      return database.getDocumentText(filePath);
    },
    listDocxImages(filePath) {
      return adapter.listDocxImages(filePath);
    },
    copyDocxImageToClipboard(filePath, mediaPath) {
      return adapter.copyDocxImageToClipboard(filePath, mediaPath);
    },
    documentImagePathToPreviewUrl(filePath) {
      return adapter.documentImagePathToPreviewUrl(filePath);
    },
    async search(query) {
      const [documents, documentTexts] = await Promise.all([listDocuments(), listDocumentTextsSafely()]);
      return getDocumentSearchResults(documents, query, documentTexts);
    },
    openDocument(filePath) {
      return adapter.openDocumentFile(filePath);
    }
  };
};
