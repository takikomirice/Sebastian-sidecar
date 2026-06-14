import type { Part } from "../../types/part";
import type { SebastianSqliteDatabase } from "../storage/sqliteDatabase";
import { matchesPartQuery } from "./partSearch";

const STORAGE_KEY = "sebastian.parts.v0";

const isStoredPartArray = (value: unknown): value is Part[] => Array.isArray(value);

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

    if (!isStoredPartArray(parsed)) {
      console.warn("Stored parts data is not an array. Falling back to an empty list.");
      return [];
    }

    return parsed;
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
