import {
  AGENT_REASONING_EFFORT_STORAGE_KEY,
  type AgentReasoningEffort
} from "../ai/agentReasoningEffort";
import { AGENT_ADAPTER_KIND_STORAGE_KEY, type AgentAdapterKind } from "../ai/aiAdapterFactory";
import {
  createLocalStorageAgentThreadsRepository,
  createSqliteAgentThreadsRepository,
  type AgentThreadsRepository
} from "../agent/agentThreadsRepository";
import {
  createLocalStorageCommentsRepository,
  createSqliteCommentsRepository,
  type CommentsRepository
} from "../comments/commentsRepository";
import {
  createLocalStorageDocumentRepository,
  createSqliteDocumentRepository,
  type DocumentRepository
} from "../documents/documentRepository";
import {
  createLocalStorageImageAssetsRepository,
  createSqliteImageAssetsRepository,
  type ImageAssetsRepository
} from "../images/imageAssetsRepository";
import {
  createLocalStorageMaterialSetsRepository,
  createSqliteMaterialSetsRepository,
  type MaterialSetsRepository
} from "../materialSets/materialSetsRepository";
import { createLocalStoragePartsRepository, createSqlitePartsRepository, type PartsRepository } from "../parts/partsRepository";
import { migrateLocalStorageToSqlite } from "./localStorageMigration";
import {
  createTauriSqliteDatabase,
  isSqliteRuntimeAvailable,
  type SebastianSqliteDatabase
} from "./sqliteDatabase";

export type AppStorage = {
  commentsRepository: CommentsRepository;
  agentThreadsRepository: AgentThreadsRepository;
  partsRepository: PartsRepository;
  imageRepository: ImageAssetsRepository;
  documentRepository: DocumentRepository;
  materialSetsRepository: MaterialSetsRepository;
  ensureInitialized: () => Promise<void>;
  saveAgentAdapterKind: (kind: AgentAdapterKind) => Promise<void>;
  saveAgentReasoningEffort: (effort: AgentReasoningEffort) => Promise<void>;
};

const getBrowserStorage = (): Storage | null => {
  if (typeof window === "undefined") {
    return null;
  }

  return window.localStorage;
};

const createSqliteInitializer = (
  database: SebastianSqliteDatabase,
  storage: Pick<Storage, "getItem"> | null
): (() => Promise<void>) => {
  let initializationPromise: Promise<void> | null = null;

  return async () => {
    if (!storage) {
      return;
    }

    initializationPromise ??= migrateLocalStorageToSqlite(database, storage).then(() => undefined);
    await initializationPromise;
  };
};

const saveSetting = async (
  database: SebastianSqliteDatabase,
  key: string,
  value: string
): Promise<void> => {
  try {
    await database.setSetting(key, value);
  } catch (error) {
    console.warn(`Failed to save SQLite setting ${key}.`, error);
  }
};

export const createAppStorage = (): AppStorage => {
  if (!isSqliteRuntimeAvailable()) {
    return {
      commentsRepository: createLocalStorageCommentsRepository(),
      agentThreadsRepository: createLocalStorageAgentThreadsRepository(),
      partsRepository: createLocalStoragePartsRepository(),
      imageRepository: createLocalStorageImageAssetsRepository(),
      documentRepository: createLocalStorageDocumentRepository(),
      materialSetsRepository: createLocalStorageMaterialSetsRepository(),
      ensureInitialized: async () => undefined,
      saveAgentAdapterKind: async () => undefined,
      saveAgentReasoningEffort: async () => undefined
    };
  }

  const database = createTauriSqliteDatabase();

  return {
    commentsRepository: createSqliteCommentsRepository(database),
    agentThreadsRepository: createSqliteAgentThreadsRepository(database),
    partsRepository: createSqlitePartsRepository(database),
    imageRepository: createSqliteImageAssetsRepository(database),
    documentRepository: createSqliteDocumentRepository(database),
    materialSetsRepository: createSqliteMaterialSetsRepository(database),
    ensureInitialized: createSqliteInitializer(database, getBrowserStorage()),
    saveAgentAdapterKind: (kind) => saveSetting(database, AGENT_ADAPTER_KIND_STORAGE_KEY, kind),
    saveAgentReasoningEffort: (effort) => saveSetting(database, AGENT_REASONING_EFFORT_STORAGE_KEY, effort)
  };
};
