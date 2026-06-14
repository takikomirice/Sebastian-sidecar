import { invoke, isTauri } from "@tauri-apps/api/core";
import type { DocumentAsset } from "../documents/documentTypes";
import type { ImageAsset } from "../../types/image";
import type { Part } from "../../types/part";

export type AssetKind = "image" | "document";

export type SqliteAssetFolder = {
  id: string;
  kind: AssetKind;
  path: string;
  addedAt: string;
  updatedAt: string;
};

export type MaterialSet = {
  id: string;
  name: string;
  description: string;
  agentInstructions: string;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
};

export type AssetForStorage = Pick<
  ImageAsset | DocumentAsset,
  "id" | "filePath" | "fileName" | "parentPath" | "parentFolderName" | "extension" | "modifiedAt" | "size"
>;

type SqliteAssetRecord = Omit<AssetForStorage, "modifiedAt" | "size"> & {
  modifiedAt: string | number | null;
  size: number | null;
  indexedAt: string;
};

export type AssetFolderInput = {
  kind: AssetKind;
  path: string;
  addedAt: string;
  updatedAt: string;
};

export type SebastianSqliteDatabase = {
  getAppMeta: (key: string) => Promise<string | null>;
  setAppMeta: (key: string, value: string) => Promise<void>;
  listAssetFolders: (kind: AssetKind) => Promise<SqliteAssetFolder[]>;
  upsertAssetFolder: (folder: AssetFolderInput) => Promise<void>;
  listAssets: (kind: AssetKind) => Promise<AssetForStorage[]>;
  replaceAssets: (kind: AssetKind, assets: AssetForStorage[]) => Promise<void>;
  listParts: () => Promise<Part[]>;
  savePart: (part: Part) => Promise<void>;
  deletePart: (id: string) => Promise<void>;
  getSetting: (key: string) => Promise<string | null>;
  setSetting: (key: string, value: string) => Promise<void>;
  listMaterialSets: () => Promise<MaterialSet[]>;
  saveMaterialSet: (materialSet: MaterialSet) => Promise<void>;
  deleteMaterialSet: (id: string) => Promise<void>;
  listMaterialSetFolders: (materialSetId: string) => Promise<SqliteAssetFolder[]>;
  addMaterialSetFolder: (materialSetId: string, folderId: string) => Promise<void>;
  listMaterialSetPartIds: (materialSetId: string) => Promise<string[]>;
  addMaterialSetPart: (materialSetId: string, partId: string) => Promise<void>;
};

export const isSqliteRuntimeAvailable = (): boolean => isTauri();

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const toModifiedAtIso = (value: SqliteAssetRecord["modifiedAt"]): string => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }

  if (typeof value === "string" && value.trim()) {
    return value;
  }

  return new Date(0).toISOString();
};

const toOptionalSize = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const fromSqliteAssetRecord = (value: unknown): AssetForStorage | null => {
  if (!isRecord(value)) {
    return null;
  }

  const { id, filePath, fileName, parentPath, parentFolderName, extension, modifiedAt, size } = value;

  if (
    typeof id !== "string" ||
    typeof filePath !== "string" ||
    typeof fileName !== "string" ||
    typeof parentPath !== "string" ||
    typeof parentFolderName !== "string" ||
    typeof extension !== "string" ||
    !(typeof modifiedAt === "string" || typeof modifiedAt === "number" || modifiedAt === null)
  ) {
    return null;
  }

  return {
    id,
    filePath,
    fileName,
    parentPath,
    parentFolderName,
    extension,
    modifiedAt: toModifiedAtIso(modifiedAt),
    size: toOptionalSize(size)
  };
};

const fromSqliteAssetRecords = (values: unknown[]): AssetForStorage[] => {
  const assets: AssetForStorage[] = [];

  for (const value of values) {
    const asset = fromSqliteAssetRecord(value);

    if (!asset) {
      console.warn("SQLite asset data is not valid. Skipping this asset.", value);
      continue;
    }

    assets.push(asset);
  }

  return assets;
};

export const createTauriSqliteDatabase = (
  now: () => string = () => new Date().toISOString()
): SebastianSqliteDatabase => ({
  getAppMeta(key) {
    return invoke<string | null>("sqlite_get_app_meta", { key });
  },
  async setAppMeta(key, value) {
    await invoke("sqlite_set_app_meta", { key, value });
  },
  listAssetFolders(kind) {
    return invoke<SqliteAssetFolder[]>("sqlite_list_asset_folders", { kind });
  },
  async upsertAssetFolder(folder) {
    await invoke("sqlite_upsert_asset_folder", folder);
  },
  async listAssets(kind) {
    const assets = await invoke<unknown[]>("sqlite_list_assets", { kind });
    return fromSqliteAssetRecords(assets);
  },
  async replaceAssets(kind, assets) {
    await invoke("sqlite_replace_assets", {
      kind,
      assets,
      indexedAt: now()
    });
  },
  listParts() {
    return invoke<Part[]>("sqlite_list_parts");
  },
  async savePart(part) {
    await invoke("sqlite_save_part", { part });
  },
  async deletePart(id) {
    await invoke("sqlite_delete_part", { id });
  },
  getSetting(key) {
    return invoke<string | null>("sqlite_get_setting", { key });
  },
  async setSetting(key, value) {
    await invoke("sqlite_set_setting", { key, value });
  },
  listMaterialSets() {
    return invoke<MaterialSet[]>("sqlite_list_material_sets");
  },
  async saveMaterialSet(materialSet) {
    await invoke("sqlite_save_material_set", { materialSet });
  },
  async deleteMaterialSet(id) {
    await invoke("sqlite_delete_material_set", { id });
  },
  listMaterialSetFolders(materialSetId) {
    return invoke<SqliteAssetFolder[]>("sqlite_list_material_set_folders", { materialSetId });
  },
  async addMaterialSetFolder(materialSetId, folderId) {
    await invoke("sqlite_add_material_set_folder", { materialSetId, folderId });
  },
  listMaterialSetPartIds(materialSetId) {
    return invoke<string[]>("sqlite_list_material_set_part_ids", { materialSetId });
  },
  async addMaterialSetPart(materialSetId, partId) {
    await invoke("sqlite_add_material_set_part", { materialSetId, partId });
  }
});
