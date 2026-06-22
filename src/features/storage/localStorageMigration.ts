import { AGENT_REASONING_EFFORT_STORAGE_KEY } from "../ai/agentReasoningEffort";
import { AGENT_ADAPTER_KIND_STORAGE_KEY } from "../ai/aiAdapterFactory";
import type { AssetKind, SebastianSqliteDatabase } from "./sqliteDatabase";
import type { Part } from "../../types/part";
import {
  createDefaultCommentSet,
  normalizeComment
} from "../comments/commentsRepository";
import type { CommentItem } from "../comments/commentTypes";

export const LOCAL_STORAGE_MIGRATION_META_KEY = "localStorageMigration.v0.completedAt";

const IMAGE_FOLDERS_STORAGE_KEY = "sebastian.imageFolders.v0";
const DOCUMENT_FOLDERS_STORAGE_KEY = "sebastian.documentFolders.v0";
const PARTS_STORAGE_KEY = "sebastian.parts.v0";
const COMMENTS_STORAGE_KEY = "sebastian.comments.v0";
const SETTINGS_STORAGE_KEYS = [AGENT_REASONING_EFFORT_STORAGE_KEY, AGENT_ADAPTER_KIND_STORAGE_KEY] as const;

type StoredFolder = {
  id: string;
  path: string;
  addedAt: string;
};

export type LocalStorageMigrationResult = {
  migrated: boolean;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const isStoredFolder = (value: unknown): value is StoredFolder => {
  if (!isRecord(value)) {
    return false;
  }

  return typeof value.id === "string" && typeof value.path === "string" && typeof value.addedAt === "string";
};

const isStoredPart = (value: unknown): value is Part => {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.category === "string" &&
    isStringArray(value.tags) &&
    typeof value.body === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string" &&
    (value.lastUsedAt === undefined || typeof value.lastUsedAt === "string") &&
    (value.useCount === undefined || typeof value.useCount === "number") &&
    (value.isFavorite === undefined || typeof value.isFavorite === "boolean")
  );
};

type StoredComment = Omit<CommentItem, "commentSetId"> & {
  commentSetId?: string;
};

const isStoredComment = (value: unknown): value is StoredComment => {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    (value.commentSetId === undefined || typeof value.commentSetId === "string") &&
    typeof value.title === "string" &&
    typeof value.body === "string" &&
    typeof value.category === "string" &&
    isStringArray(value.tags) &&
    typeof value.isFavorite === "boolean" &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string" &&
    (value.lastUsedAt === null || typeof value.lastUsedAt === "string")
  );
};

const readStorageValue = (storage: Pick<Storage, "getItem">, key: string): string | null => {
  try {
    return storage.getItem(key);
  } catch (error) {
    console.warn(`Failed to read localStorage key ${key}.`, error);
    return null;
  }
};

const parseArray = <T>(
  storage: Pick<Storage, "getItem">,
  key: string,
  isItem: (value: unknown) => value is T
): T[] => {
  const raw = readStorageValue(storage, key);

  if (!raw) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!Array.isArray(parsed) || !parsed.every(isItem)) {
      console.warn(`Stored localStorage key ${key} is not valid. Skipping migration for this key.`);
      return [];
    }

    return parsed;
  } catch (error) {
    console.warn(`Stored localStorage key ${key} is corrupted. Skipping migration for this key.`, error);
    return [];
  }
};

const migrateFolders = async (
  database: SebastianSqliteDatabase,
  kind: AssetKind,
  folders: StoredFolder[],
  updatedAt: string
): Promise<void> => {
  for (const folder of folders) {
    await database.upsertAssetFolder({
      kind,
      path: folder.path,
      addedAt: folder.addedAt,
      updatedAt
    });
  }
};

const migrateSettings = async (
  database: SebastianSqliteDatabase,
  storage: Pick<Storage, "getItem">
): Promise<void> => {
  for (const key of SETTINGS_STORAGE_KEYS) {
    const value = readStorageValue(storage, key);

    if (typeof value === "string") {
      await database.setSetting(key, value);
    }
  }
};

export const migrateLocalStorageToSqlite = async (
  database: SebastianSqliteDatabase,
  storage: Pick<Storage, "getItem">,
  now: () => string = () => new Date().toISOString()
): Promise<LocalStorageMigrationResult> => {
  const existingMigration = await database.getAppMeta(LOCAL_STORAGE_MIGRATION_META_KEY);

  if (existingMigration) {
    return { migrated: false };
  }

  const migratedAt = now();
  const imageFolders = parseArray(storage, IMAGE_FOLDERS_STORAGE_KEY, isStoredFolder);
  const documentFolders = parseArray(storage, DOCUMENT_FOLDERS_STORAGE_KEY, isStoredFolder);
  const parts = parseArray(storage, PARTS_STORAGE_KEY, isStoredPart);
  const comments = parseArray(storage, COMMENTS_STORAGE_KEY, isStoredComment).map(normalizeComment);

  await migrateFolders(database, "image", imageFolders, migratedAt);
  await migrateFolders(database, "document", documentFolders, migratedAt);

  for (const part of parts) {
    await database.savePart(part);
  }

  if (comments.length > 0) {
    await database.saveCommentSet(createDefaultCommentSet(migratedAt));

    for (const comment of comments) {
      await database.saveComment(comment);
    }
  }

  await migrateSettings(database, storage);
  await database.setAppMeta(LOCAL_STORAGE_MIGRATION_META_KEY, migratedAt);

  return { migrated: true };
};
