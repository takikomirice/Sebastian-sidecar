import { invoke, isTauri } from "@tauri-apps/api/core";
import type { DocumentAsset } from "../../features/documents/documentTypes";
import { normalizeDocumentExtension } from "../../features/documents/documentTypes";

type TauriDocumentAsset = Omit<DocumentAsset, "modifiedAt"> & {
  modifiedAt: number | string | null;
};

export type DocumentFileSystemAdapter = {
  selectDocumentFolder: () => Promise<string | null>;
  scanDocumentFolder: (folderPath: string) => Promise<DocumentAsset[]>;
  openDocumentFile: (filePath: string) => Promise<void>;
};

const toModifiedAtIso = (value: TauriDocumentAsset["modifiedAt"]): string => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }

  if (typeof value === "string" && value.trim()) {
    return value;
  }

  return new Date(0).toISOString();
};

const fromTauriDocumentAsset = (document: TauriDocumentAsset): DocumentAsset => ({
  ...document,
  extension: normalizeDocumentExtension(document.extension),
  modifiedAt: toModifiedAtIso(document.modifiedAt)
});

export const createTauriDocumentFileSystemAdapter = (): DocumentFileSystemAdapter => ({
  async selectDocumentFolder() {
    if (!isTauri()) {
      return null;
    }

    return invoke<string | null>("select_document_folder");
  },
  async scanDocumentFolder(folderPath) {
    if (!isTauri()) {
      return [];
    }

    const documents = await invoke<TauriDocumentAsset[]>("scan_document_folder", { folderPath });
    return documents.map(fromTauriDocumentAsset);
  },
  async openDocumentFile(filePath) {
    if (!isTauri()) {
      throw new Error("Tauri runtime is not available.");
    }

    await invoke("open_document_file", { filePath });
  }
});
