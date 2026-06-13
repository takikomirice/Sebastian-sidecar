import {
  createTauriDocumentFileSystemAdapter,
  type DocumentFileSystemAdapter
} from "../../adapters/document/documentFileSystemAdapter";
import { getDocumentSearchResults } from "./documentSearch";
import type { DocumentAsset, DocumentFolder } from "./documentTypes";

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
  search: (query: string) => Promise<DocumentAsset[]>;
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

const sortDocuments = (documents: DocumentAsset[]): DocumentAsset[] =>
  [...documents].sort((left, right) => {
    const modifiedAtComparison = right.modifiedAt.localeCompare(left.modifiedAt);

    if (modifiedAtComparison !== 0) {
      return modifiedAtComparison;
    }

    return left.fileName.localeCompare(right.fileName, "ja-JP");
  });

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

  const listDocuments = async (): Promise<DocumentAsset[]> => {
    const folders = readFolders();
    const documentsByFolder = await Promise.all(
      folders.map(async (folder) => {
        try {
          return await adapter.scanDocumentFolder(folder.path);
        } catch (error) {
          console.warn("Failed to scan document folder. Skipping it.", folder.path, error);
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
    async search(query) {
      return getDocumentSearchResults(await listDocuments(), query);
    },
    openDocument(filePath) {
      return adapter.openDocumentFile(filePath);
    }
  };
};
