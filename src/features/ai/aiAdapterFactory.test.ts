import { describe, expect, it, vi } from "vitest";
import {
  AGENT_ADAPTER_KIND_STORAGE_KEY,
  type AgentAdapterStorage,
  createAiAdapterByKind,
  getInitialAgentAdapterKind,
  normalizeAgentAdapterKind
} from "./aiAdapterFactory";

vi.mock("./codexAppServerAdapter", () => ({
  createCodexAppServerAdapter: () => ({
    createCheckQuestion: vi.fn().mockResolvedValue("codex check"),
    createAgentResponse: vi.fn().mockResolvedValue("codex response")
  })
}));

type TestStorage = AgentAdapterStorage & {
  values: Record<string, string>;
};

const createTestStorage = (values: Record<string, string> = {}): TestStorage => ({
  values: { ...values },
  getItem(key: string): string | null {
    return Object.prototype.hasOwnProperty.call(this.values, key) ? this.values[key] : null;
  },
  setItem(key: string, value: string): void {
    this.values[key] = value;
  }
});

describe("agent adapter kind", () => {
  it("normalizes unknown adapter kind values to mock", () => {
    expect(normalizeAgentAdapterKind("mock")).toBe("mock");
    expect(normalizeAgentAdapterKind("codex")).toBe("codex");
    expect(normalizeAgentAdapterKind("unexpected")).toBe("mock");
    expect(normalizeAgentAdapterKind(undefined)).toBe("mock");
  });

  it("falls back to mock and repairs storage when localStorage contains an invalid kind", () => {
    const storage = createTestStorage({
      [AGENT_ADAPTER_KIND_STORAGE_KEY]: "invalid"
    });

    expect(
      getInitialAgentAdapterKind({ VITE_ENABLE_MOCK_AGENT: "true", VITE_AGENT_ADAPTER: "codex" }, storage)
    ).toBe("mock");
    expect(storage.values[AGENT_ADAPTER_KIND_STORAGE_KEY]).toBe("mock");
  });

  it("uses codex in normal mode even when env requests mock", () => {
    const storage = createTestStorage();

    expect(getInitialAgentAdapterKind({ VITE_AGENT_ADAPTER: "mock" }, storage)).toBe("codex");
  });

  it("uses codex in normal mode even when localStorage contains mock", () => {
    const storage = createTestStorage({
      [AGENT_ADAPTER_KIND_STORAGE_KEY]: "mock"
    });

    expect(getInitialAgentAdapterKind({}, storage)).toBe("codex");
  });

  it("uses codex from env in development mock mode when localStorage has no saved kind", () => {
    const storage = createTestStorage();

    expect(
      getInitialAgentAdapterKind({ VITE_ENABLE_MOCK_AGENT: "true", VITE_AGENT_ADAPTER: "codex" }, storage)
    ).toBe("codex");
  });

  it("uses localStorage before env in development mock mode when both are set", () => {
    const storage = createTestStorage({
      [AGENT_ADAPTER_KIND_STORAGE_KEY]: "mock"
    });

    expect(
      getInitialAgentAdapterKind({ VITE_ENABLE_MOCK_AGENT: "true", VITE_AGENT_ADAPTER: "codex" }, storage)
    ).toBe("mock");
  });
});

describe("createAiAdapterByKind", () => {
  it("uses the mock adapter for mock", async () => {
    const adapter = createAiAdapterByKind("mock");

    await expect(
      adapter.createAgentResponse({
        mode: "question",
        prompt: "prompt",
        userInput: "光合成"
      })
    ).resolves.toContain("問い候補:");
  });

  it("uses the Codex adapter for codex", async () => {
    const adapter = createAiAdapterByKind("codex");

    await expect(
      adapter.createAgentResponse({
        mode: "question",
        prompt: "prompt",
        userInput: "光合成"
      })
    ).resolves.toBe("codex response");
  });
});
