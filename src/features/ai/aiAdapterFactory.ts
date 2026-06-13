import type { AiAdapter } from "./aiAdapter";
import { createMockAiAdapter } from "./aiAdapter";
import { createCodexAppServerAdapter } from "./codexAppServerAdapter";

export type AgentAdapterKind = "mock" | "codex";

export type AgentAdapterEnv = {
  VITE_AGENT_ADAPTER?: string;
  VITE_ENABLE_MOCK_AGENT?: string;
};

export type AgentAdapterStorage = Pick<Storage, "getItem" | "setItem">;

export const AGENT_ADAPTER_KIND_STORAGE_KEY = "sebastian.agent.adapterKind";

export const normalizeAgentAdapterKind = (value: string | null | undefined): AgentAdapterKind =>
  value === "codex" ? "codex" : "mock";

const isStoredAgentAdapterKind = (value: string | null): value is AgentAdapterKind =>
  value === "mock" || value === "codex";

export const isMockAgentEnabled = (env: AgentAdapterEnv): boolean => env.VITE_ENABLE_MOCK_AGENT === "true";

const getBrowserStorage = (): AgentAdapterStorage | null => {
  if (typeof window === "undefined") {
    return null;
  }

  return window.localStorage;
};

export const saveAgentAdapterKind = (
  kind: AgentAdapterKind,
  storage: AgentAdapterStorage | null = getBrowserStorage()
): void => {
  if (!storage) {
    return;
  }

  try {
    storage.setItem(AGENT_ADAPTER_KIND_STORAGE_KEY, kind);
  } catch (error) {
    console.warn("Failed to save AGENT adapter kind.", error);
  }
};

export const getInitialAgentAdapterKind = (
  env: AgentAdapterEnv,
  storage: AgentAdapterStorage | null = getBrowserStorage()
): AgentAdapterKind => {
  if (!isMockAgentEnabled(env)) {
    return "codex";
  }

  if (storage) {
    try {
      const storedKind = storage.getItem(AGENT_ADAPTER_KIND_STORAGE_KEY);

      if (isStoredAgentAdapterKind(storedKind)) {
        return storedKind;
      }

      if (storedKind !== null) {
        saveAgentAdapterKind("mock", storage);
        return "mock";
      }
    } catch (error) {
      console.warn("Failed to read AGENT adapter kind.", error);
    }
  }

  return normalizeAgentAdapterKind(env.VITE_AGENT_ADAPTER);
};

export const createAiAdapterByKind = (kind: AgentAdapterKind): AiAdapter =>
  kind === "codex" ? createCodexAppServerAdapter() : createMockAiAdapter();

export const createAiAdapter = (env: AgentAdapterEnv): AiAdapter =>
  createAiAdapterByKind(getInitialAgentAdapterKind(env));
