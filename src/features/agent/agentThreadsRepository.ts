import type { SebastianSqliteDatabase } from "../storage/sqliteDatabase";
import type { AgentThread } from "./agentTypes";

const LOCAL_STORAGE_AGENT_THREADS_KEY = "sebastian.agentThreads.v0";

export type AgentThreadsRepository = {
  list: (materialSetId: string) => Promise<AgentThread[]>;
  save: (thread: AgentThread) => Promise<void>;
  delete: (id: string) => Promise<void>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isAgentThread = (value: unknown): value is AgentThread => {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.materialSetId === "string" &&
    typeof value.title === "string" &&
    Array.isArray(value.messages) &&
    value.messages.every(
      (message) =>
        isRecord(message) &&
        typeof message.id === "string" &&
        (message.role === "user" || message.role === "assistant" || message.role === "system") &&
        typeof message.content === "string" &&
        typeof message.createdAt === "string"
    ) &&
    typeof value.answerDraft === "string" &&
    typeof value.instructions === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
};

const readThreads = (storage: Pick<Storage, "getItem">): AgentThread[] => {
  const raw = storage.getItem(LOCAL_STORAGE_AGENT_THREADS_KEY);

  if (!raw) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isAgentThread) : [];
  } catch (error) {
    console.warn("Stored AGENT chat data is corrupted. Falling back to an empty list.", error);
    return [];
  }
};

const sortThreads = (threads: AgentThread[]): AgentThread[] =>
  [...threads].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || left.title.localeCompare(right.title, "ja-JP"));

export const createSqliteAgentThreadsRepository = (database: SebastianSqliteDatabase): AgentThreadsRepository => ({
  async list(materialSetId) {
    return sortThreads(await database.listAgentThreads(materialSetId));
  },
  save(thread) {
    return database.saveAgentThread(thread);
  },
  delete(id) {
    return database.deleteAgentThread(id);
  }
});

export const createLocalStorageAgentThreadsRepository = (
  storage: Storage = window.localStorage
): AgentThreadsRepository => {
  const writeThreads = (threads: AgentThread[]): void => {
    storage.setItem(LOCAL_STORAGE_AGENT_THREADS_KEY, JSON.stringify(threads));
  };

  return {
    async list(materialSetId) {
      return sortThreads(readThreads(storage).filter((thread) => thread.materialSetId === materialSetId));
    },
    async save(thread) {
      const threads = readThreads(storage);
      const exists = threads.some((candidate) => candidate.id === thread.id);
      writeThreads(exists ? threads.map((candidate) => (candidate.id === thread.id ? thread : candidate)) : [...threads, thread]);
    },
    async delete(id) {
      writeThreads(readThreads(storage).filter((thread) => thread.id !== id));
    }
  };
};
