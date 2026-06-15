import type { AssetKind, MaterialSet, SebastianSqliteDatabase, SqliteAssetFolder } from "../storage/sqliteDatabase";

export const ALL_MATERIAL_SETS_ID = "__all__";
export const MATERIAL_SET_LAST_SELECTED_SETTING_KEY = "sebastian.materialSets.lastSelectedId";

const LOCAL_STORAGE_SETS_KEY = "sebastian.materialSets.v0";
const LOCAL_STORAGE_FOLDER_LINKS_KEY = "sebastian.materialSetFolders.v0";
const LOCAL_STORAGE_PART_LINKS_KEY = "sebastian.materialSetParts.v0";

type MaterialSetInput = Pick<MaterialSet, "name" | "description" | "agentInstructions">;
type MaterialSetFolderInput = {
  kind: AssetKind;
  folderPath: string;
};
type MaterialSetFolderLink = {
  materialSetId: string;
  folderId: string;
};
type MaterialSetPartLink = {
  materialSetId: string;
  partId: string;
};

export type MaterialSetsRepository = {
  list: () => Promise<MaterialSet[]>;
  create: (input: MaterialSetInput) => Promise<MaterialSet>;
  update: (id: string, input: MaterialSetInput) => Promise<MaterialSet>;
  delete: (id: string) => Promise<void>;
  addFolder: (materialSetId: string, kind: AssetKind, folderPath: string) => Promise<void>;
  replaceFolders: (materialSetId: string, folders: MaterialSetFolderInput[]) => Promise<void>;
  listFolders: (materialSetId: string) => Promise<SqliteAssetFolder[]>;
  addPart: (materialSetId: string, partId: string) => Promise<void>;
  listPartIds: (materialSetId: string) => Promise<string[]>;
  saveLastSelectedId: (id: string) => Promise<void>;
  loadLastSelectedId: () => Promise<string>;
};

export const getAssetFolderStorageId = (kind: AssetKind, folderPath: string): string => `${kind}:${folderPath}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isMaterialSet = (value: unknown): value is MaterialSet => {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.description === "string" &&
    typeof value.agentInstructions === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string" &&
    (value.lastUsedAt === null || typeof value.lastUsedAt === "string")
  );
};

const isFolderLink = (value: unknown): value is MaterialSetFolderLink =>
  isRecord(value) && typeof value.materialSetId === "string" && typeof value.folderId === "string";

const isPartLink = (value: unknown): value is MaterialSetPartLink =>
  isRecord(value) && typeof value.materialSetId === "string" && typeof value.partId === "string";

const parseAssetKind = (value: string): AssetKind | null => {
  if (value === "image" || value === "document") {
    return value;
  }

  return null;
};

const parseArray = <T>(raw: string | null, isItem: (value: unknown) => value is T): T[] => {
  if (!raw) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every(isItem) ? parsed : [];
  } catch (error) {
    console.warn("Stored material set data is corrupted. Falling back to an empty list.", error);
    return [];
  }
};

const sortMaterialSets = (materialSets: MaterialSet[]): MaterialSet[] =>
  [...materialSets].sort((left, right) => {
    const lastUsedComparison = (right.lastUsedAt ?? "").localeCompare(left.lastUsedAt ?? "");

    if (lastUsedComparison !== 0) {
      return lastUsedComparison;
    }

    return left.name.localeCompare(right.name, "ja-JP");
  });

export const createSqliteMaterialSetsRepository = (
  database: SebastianSqliteDatabase,
  now: () => string = () => new Date().toISOString(),
  createId: () => string = () => `material-set-${Date.now()}-${Math.random().toString(36).slice(2)}`
): MaterialSetsRepository => {
  const list = async (): Promise<MaterialSet[]> => sortMaterialSets(await database.listMaterialSets());

  return {
    list,
    async create(input) {
      const savedAt = now();
      const materialSet: MaterialSet = {
        id: createId(),
        name: input.name.trim() || "新しい教材セット",
        description: input.description.trim(),
        agentInstructions: input.agentInstructions.trim(),
        createdAt: savedAt,
        updatedAt: savedAt,
        lastUsedAt: savedAt
      };
      await database.saveMaterialSet(materialSet);
      return materialSet;
    },
    async update(id, input) {
      const existing = (await list()).find((materialSet) => materialSet.id === id);
      const savedAt = now();
      const materialSet: MaterialSet = {
        id,
        name: input.name.trim() || "新しい教材セット",
        description: input.description.trim(),
        agentInstructions: input.agentInstructions.trim(),
        createdAt: existing?.createdAt ?? savedAt,
        updatedAt: savedAt,
        lastUsedAt: existing?.lastUsedAt ?? savedAt
      };
      await database.saveMaterialSet(materialSet);
      return materialSet;
    },
    delete(id) {
      return database.deleteMaterialSet(id);
    },
    addFolder(materialSetId, kind, folderPath) {
      return database.addMaterialSetFolder(materialSetId, getAssetFolderStorageId(kind, folderPath));
    },
    replaceFolders(materialSetId, folders) {
      return database.replaceMaterialSetFolders(
        materialSetId,
        folders.map((folder) => getAssetFolderStorageId(folder.kind, folder.folderPath))
      );
    },
    listFolders(materialSetId) {
      return database.listMaterialSetFolders(materialSetId);
    },
    addPart(materialSetId, partId) {
      return database.addMaterialSetPart(materialSetId, partId);
    },
    listPartIds(materialSetId) {
      return database.listMaterialSetPartIds(materialSetId);
    },
    saveLastSelectedId(id) {
      return database.setSetting(MATERIAL_SET_LAST_SELECTED_SETTING_KEY, id);
    },
    async loadLastSelectedId() {
      const storedId = await database.getSetting(MATERIAL_SET_LAST_SELECTED_SETTING_KEY);

      if (!storedId || storedId === ALL_MATERIAL_SETS_ID) {
        return ALL_MATERIAL_SETS_ID;
      }

      const exists = (await list()).some((materialSet) => materialSet.id === storedId);
      return exists ? storedId : ALL_MATERIAL_SETS_ID;
    }
  };
};

export const createLocalStorageMaterialSetsRepository = (
  storage: Storage = window.localStorage,
  now: () => string = () => new Date().toISOString(),
  createId: () => string = () => `material-set-${Date.now()}-${Math.random().toString(36).slice(2)}`
): MaterialSetsRepository => {
  const readSets = (): MaterialSet[] => sortMaterialSets(parseArray(storage.getItem(LOCAL_STORAGE_SETS_KEY), isMaterialSet));
  const writeSets = (materialSets: MaterialSet[]): void => {
    storage.setItem(LOCAL_STORAGE_SETS_KEY, JSON.stringify(materialSets));
  };
  const readFolderLinks = (): MaterialSetFolderLink[] =>
    parseArray(storage.getItem(LOCAL_STORAGE_FOLDER_LINKS_KEY), isFolderLink);
  const writeFolderLinks = (links: MaterialSetFolderLink[]): void => {
    storage.setItem(LOCAL_STORAGE_FOLDER_LINKS_KEY, JSON.stringify(links));
  };
  const readPartLinks = (): MaterialSetPartLink[] => parseArray(storage.getItem(LOCAL_STORAGE_PART_LINKS_KEY), isPartLink);
  const writePartLinks = (links: MaterialSetPartLink[]): void => {
    storage.setItem(LOCAL_STORAGE_PART_LINKS_KEY, JSON.stringify(links));
  };

  return {
    async list() {
      return readSets();
    },
    async create(input) {
      const savedAt = now();
      const materialSet: MaterialSet = {
        id: createId(),
        name: input.name.trim() || "新しい教材セット",
        description: input.description.trim(),
        agentInstructions: input.agentInstructions.trim(),
        createdAt: savedAt,
        updatedAt: savedAt,
        lastUsedAt: savedAt
      };
      writeSets([...readSets(), materialSet]);
      return materialSet;
    },
    async update(id, input) {
      const savedAt = now();
      const materialSet = readSets().find((candidate) => candidate.id === id);
      const nextMaterialSet: MaterialSet = {
        id,
        name: input.name.trim() || "新しい教材セット",
        description: input.description.trim(),
        agentInstructions: input.agentInstructions.trim(),
        createdAt: materialSet?.createdAt ?? savedAt,
        updatedAt: savedAt,
        lastUsedAt: materialSet?.lastUsedAt ?? savedAt
      };
      writeSets(readSets().map((candidate) => (candidate.id === id ? nextMaterialSet : candidate)));
      return nextMaterialSet;
    },
    async delete(id) {
      writeSets(readSets().filter((materialSet) => materialSet.id !== id));
      writeFolderLinks(readFolderLinks().filter((link) => link.materialSetId !== id));
      writePartLinks(readPartLinks().filter((link) => link.materialSetId !== id));
      if (storage.getItem(MATERIAL_SET_LAST_SELECTED_SETTING_KEY) === id) {
        storage.setItem(MATERIAL_SET_LAST_SELECTED_SETTING_KEY, ALL_MATERIAL_SETS_ID);
      }
    },
    async addFolder(materialSetId, kind, folderPath) {
      const folderId = getAssetFolderStorageId(kind, folderPath);
      const links = readFolderLinks();

      if (!links.some((link) => link.materialSetId === materialSetId && link.folderId === folderId)) {
        writeFolderLinks([...links, { materialSetId, folderId }]);
      }
    },
    async replaceFolders(materialSetId, folders) {
      const nextFolderIds = Array.from(
        new Set(folders.map((folder) => getAssetFolderStorageId(folder.kind, folder.folderPath)))
      );
      const linksForOtherMaterialSets = readFolderLinks().filter((link) => link.materialSetId !== materialSetId);
      writeFolderLinks([
        ...linksForOtherMaterialSets,
        ...nextFolderIds.map((folderId) => ({ materialSetId, folderId }))
      ]);
    },
    async listFolders(materialSetId) {
      return readFolderLinks().flatMap((link) => {
        if (link.materialSetId !== materialSetId) {
          return [];
        }

          const separatorIndex = link.folderId.indexOf(":");

          if (separatorIndex < 0) {
            return [];
          }

          const kind = parseAssetKind(link.folderId.slice(0, separatorIndex));

          if (!kind) {
            return [];
          }

          const path = link.folderId.slice(separatorIndex + 1);

          return [{
            id: link.folderId,
            kind,
            path,
            addedAt: "",
            updatedAt: ""
          }];
        });
    },
    async addPart(materialSetId, partId) {
      const links = readPartLinks();

      if (!links.some((link) => link.materialSetId === materialSetId && link.partId === partId)) {
        writePartLinks([...links, { materialSetId, partId }]);
      }
    },
    async listPartIds(materialSetId) {
      return readPartLinks()
        .filter((link) => link.materialSetId === materialSetId)
        .map((link) => link.partId);
    },
    async saveLastSelectedId(id) {
      storage.setItem(MATERIAL_SET_LAST_SELECTED_SETTING_KEY, id);
    },
    async loadLastSelectedId() {
      const storedId = storage.getItem(MATERIAL_SET_LAST_SELECTED_SETTING_KEY);

      if (!storedId || storedId === ALL_MATERIAL_SETS_ID) {
        return ALL_MATERIAL_SETS_ID;
      }

      return readSets().some((materialSet) => materialSet.id === storedId) ? storedId : ALL_MATERIAL_SETS_ID;
    }
  };
};
