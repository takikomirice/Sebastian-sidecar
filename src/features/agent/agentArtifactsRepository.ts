import { invoke, isTauri } from "@tauri-apps/api/core";
import type { ImageAsset } from "../../types/image";

export type AgentArtifact = {
  id: string;
  chatId: string;
  sourceFilePath: string | null;
  outputFilePath: string;
  parentArtifactId: string | null;
  createdAt: string;
  prompt: string;
  status: "active" | "discarded";
};

export type CreateAgentImageArtifactInput = {
  id: string;
  chatId: string;
  sourceFilePath: string;
  parentArtifactId: string | null;
  prompt: string;
  createdAt: string;
};

export type AgentArtifactsRepository = {
  createImageArtifact: (input: CreateAgentImageArtifactInput) => Promise<AgentArtifact>;
  listByChat: (chatId: string) => Promise<AgentArtifact[]>;
  discard: (artifactId: string, deleteFile: boolean) => Promise<void>;
  openFolder: (filePath: string) => Promise<void>;
  scanArtifactImages: () => Promise<Array<ImageAsset | unknown>>;
};

const STORAGE_KEY = "sebastian.agentArtifacts.v0";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isAgentArtifact = (value: unknown): value is AgentArtifact => {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.chatId === "string" &&
    (value.sourceFilePath === null || typeof value.sourceFilePath === "string") &&
    typeof value.outputFilePath === "string" &&
    (value.parentArtifactId === null || typeof value.parentArtifactId === "string") &&
    typeof value.createdAt === "string" &&
    typeof value.prompt === "string" &&
    (value.status === "active" || value.status === "discarded")
  );
};

const readLocalArtifacts = (storage: Pick<Storage, "getItem">): AgentArtifact[] => {
  const raw = storage.getItem(STORAGE_KEY);

  if (!raw) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isAgentArtifact) : [];
  } catch (error) {
    console.warn("Stored AGENT artifacts data is corrupted. Falling back to an empty list.", error);
    return [];
  }
};

const sortArtifacts = (artifacts: AgentArtifact[]): AgentArtifact[] =>
  [...artifacts].sort((left, right) => left.createdAt.localeCompare(right.createdAt));

export const createAgentArtifactsRepository = (
  storage: Storage | null = typeof window === "undefined" ? null : window.localStorage
): AgentArtifactsRepository => {
  if (isTauri()) {
    return {
      createImageArtifact(input) {
        return invoke<AgentArtifact>("create_agent_image_artifact", { input });
      },
      async listByChat(chatId) {
        const artifacts = await invoke<unknown>("list_agent_artifacts", { chatId });
        return Array.isArray(artifacts) ? sortArtifacts(artifacts.filter(isAgentArtifact)) : [];
      },
      async discard(artifactId, deleteFile) {
        await invoke("discard_agent_artifact", { artifactId, deleteFile });
      },
      async openFolder(filePath) {
        await invoke("open_agent_artifact_folder", { filePath });
      },
      async scanArtifactImages() {
        const images = await invoke<unknown>("scan_agent_artifact_images");
        return Array.isArray(images) ? images : [];
      }
    };
  }

  const readArtifacts = (): AgentArtifact[] => (storage ? readLocalArtifacts(storage) : []);
  const writeArtifacts = (artifacts: AgentArtifact[]): void => {
    storage?.setItem(STORAGE_KEY, JSON.stringify(artifacts));
  };

  return {
    async createImageArtifact(input) {
      const artifact: AgentArtifact = {
        id: input.id,
        chatId: input.chatId,
        sourceFilePath: input.sourceFilePath,
        outputFilePath: input.sourceFilePath,
        parentArtifactId: input.parentArtifactId,
        createdAt: input.createdAt,
        prompt: input.prompt,
        status: "active"
      };
      writeArtifacts([...readArtifacts(), artifact]);
      return artifact;
    },
    async listByChat(chatId) {
      return sortArtifacts(readArtifacts().filter((artifact) => artifact.chatId === chatId && artifact.status === "active"));
    },
    async discard(artifactId) {
      writeArtifacts(
        readArtifacts().map((artifact) =>
          artifact.id === artifactId ? { ...artifact, status: "discarded" } : artifact
        )
      );
    },
    async openFolder() {
      return undefined;
    },
    async scanArtifactImages() {
      return [];
    }
  };
};
