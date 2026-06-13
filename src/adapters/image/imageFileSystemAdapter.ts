import { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";
import type { ImageAsset } from "../../types/image";

type TauriImageAsset = Omit<ImageAsset, "modifiedAt"> & {
  modifiedAt: number | string | null;
};

export type ImageFileSystemAdapter = {
  selectImageFolder: () => Promise<string | null>;
  scanImageFolder: (folderPath: string) => Promise<ImageAsset[]>;
  copyImageToClipboard: (filePath: string) => Promise<void>;
  imagePathToPreviewUrl: (filePath: string) => string;
};

const toModifiedAtIso = (value: TauriImageAsset["modifiedAt"]): string => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }

  if (typeof value === "string" && value.trim()) {
    return value;
  }

  return new Date(0).toISOString();
};

const fromTauriImageAsset = (image: TauriImageAsset): ImageAsset => ({
  ...image,
  modifiedAt: toModifiedAtIso(image.modifiedAt)
});

export const createTauriImageFileSystemAdapter = (): ImageFileSystemAdapter => ({
  async selectImageFolder() {
    if (!isTauri()) {
      return null;
    }

    return invoke<string | null>("select_image_folder");
  },
  async scanImageFolder(folderPath) {
    if (!isTauri()) {
      return [];
    }

    const images = await invoke<TauriImageAsset[]>("scan_image_folder", { folderPath });
    return images.map(fromTauriImageAsset);
  },
  async copyImageToClipboard(filePath) {
    if (!isTauri()) {
      throw new Error("Tauri runtime is not available.");
    }

    await invoke("copy_image_to_clipboard", { filePath });
  },
  imagePathToPreviewUrl(filePath) {
    if (!isTauri()) {
      return filePath;
    }

    return convertFileSrc(filePath);
  }
});
