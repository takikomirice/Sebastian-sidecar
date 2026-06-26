import type { Part, PartKind } from "../../types/part";
import type { SebastianSqliteDatabase } from "../storage/sqliteDatabase";
import { matchesPartQuery } from "./partSearch";

const STORAGE_KEY = "sebastian.parts.v0";

type StoredPart = Omit<Part, "kind" | "filePath"> & {
  kind?: unknown;
  filePath?: unknown;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const isPartKind = (value: unknown): value is PartKind => value === "text" || value === "docx";

const isStoredPart = (value: unknown): value is StoredPart =>
  isRecord(value) &&
  typeof value.id === "string" &&
  typeof value.title === "string" &&
  typeof value.category === "string" &&
  isStringArray(value.tags) &&
  typeof value.body === "string" &&
  typeof value.createdAt === "string" &&
  typeof value.updatedAt === "string" &&
  (value.lastUsedAt === undefined || typeof value.lastUsedAt === "string") &&
  (value.useCount === undefined || typeof value.useCount === "number") &&
  (value.isFavorite === undefined || typeof value.isFavorite === "boolean") &&
  (value.filePath === undefined || typeof value.filePath === "string");

const normalizeStoredPart = (part: StoredPart): Part => {
  const { kind, filePath, ...basePart } = part;
  const normalizedKind = isPartKind(kind) ? kind : "text";
  const normalizedFilePath = typeof filePath === "string" ? filePath : undefined;

  return {
    ...basePart,
    kind: normalizedKind,
    ...(normalizedFilePath ? { filePath: normalizedFilePath } : {})
  };
};

export type PartsRepository = {
  list: () => Promise<Part[]>;
  search: (query: string) => Promise<Part[]>;
  save: (part: Part) => Promise<void>;
  delete: (id: string) => Promise<void>;
};

const preserveCorruptedValue = (storage: Storage, raw: string): void => {
  const corruptedKey = `${STORAGE_KEY}.corrupted.${Date.now()}`;

  try {
    storage.setItem(corruptedKey, raw);
    storage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.warn("Failed to preserve corrupted parts data.", error);
  }
};

const parseParts = (raw: string | null, onCorrupted?: (raw: string) => void): Part[] => {
  if (!raw) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!Array.isArray(parsed) || !parsed.every(isStoredPart)) {
      console.warn("Stored parts data is not an array. Falling back to an empty list.");
      return [];
    }

    return parsed.map(normalizeStoredPart);
  } catch (error) {
    console.warn("Stored parts data is corrupted. Falling back to an empty list.", error);
    onCorrupted?.(raw);
    return [];
  }
};

export const createLocalStoragePartsRepository = (
  storage: Storage = window.localStorage
): PartsRepository => {
  const read = (): Part[] =>
    parseParts(storage.getItem(STORAGE_KEY), (raw) => preserveCorruptedValue(storage, raw)).sort((left, right) =>
      right.updatedAt.localeCompare(left.updatedAt)
    );

  const write = (parts: Part[]): void => {
    storage.setItem(STORAGE_KEY, JSON.stringify(parts));
  };

  return {
    async list() {
      return read();
    },
    async search(query) {
      return read().filter((part) => matchesPartQuery(part, query));
    },
    async save(part) {
      const parts = read();
      const existingIndex = parts.findIndex((candidate) => candidate.id === part.id);

      if (existingIndex >= 0) {
        parts[existingIndex] = part;
      } else {
        parts.push(part);
      }

      write(parts);
    },
    async delete(id) {
      write(read().filter((part) => part.id !== id));
    }
  };
};

const sortStoredParts = (parts: Part[]): Part[] =>
  [...parts].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));

export const createSqlitePartsRepository = (database: SebastianSqliteDatabase): PartsRepository => {
  const read = async (): Promise<Part[]> => sortStoredParts(await database.listParts());

  return {
    list() {
      return read();
    },
    async search(query) {
      return (await read()).filter((part) => matchesPartQuery(part, query));
    },
    save(part) {
      return database.savePart(part);
    },
    delete(id) {
      return database.deletePart(id);
    }
  };
};
