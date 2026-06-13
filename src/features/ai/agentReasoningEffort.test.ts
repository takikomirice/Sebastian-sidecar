import { describe, expect, it } from "vitest";
import {
  AGENT_REASONING_EFFORT_STORAGE_KEY,
  getInitialAgentReasoningEffort,
  normalizeAgentReasoningEffort,
  saveAgentReasoningEffort,
  toCodexEffort,
  type AgentReasoningEffortStorage
} from "./agentReasoningEffort";

type TestStorage = AgentReasoningEffortStorage & {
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

describe("agent reasoning effort", () => {
  it("normalizes unknown reasoning effort values to high", () => {
    expect(normalizeAgentReasoningEffort("low")).toBe("low");
    expect(normalizeAgentReasoningEffort("mid")).toBe("mid");
    expect(normalizeAgentReasoningEffort("high")).toBe("high");
    expect(normalizeAgentReasoningEffort("xhigh")).toBe("xhigh");
    expect(normalizeAgentReasoningEffort("medium")).toBe("high");
    expect(normalizeAgentReasoningEffort(undefined)).toBe("high");
  });

  it("converts mid to the Codex medium effort value", () => {
    expect(toCodexEffort("low")).toBe("low");
    expect(toCodexEffort("mid")).toBe("medium");
    expect(toCodexEffort("high")).toBe("high");
    expect(toCodexEffort("xhigh")).toBe("xhigh");
  });

  it("defaults to high when localStorage has no saved effort", () => {
    expect(getInitialAgentReasoningEffort(createTestStorage())).toBe("high");
  });

  it("falls back to high and repairs storage when localStorage contains an invalid effort", () => {
    const storage = createTestStorage({
      [AGENT_REASONING_EFFORT_STORAGE_KEY]: "maximum"
    });

    expect(getInitialAgentReasoningEffort(storage)).toBe("high");
    expect(storage.values[AGENT_REASONING_EFFORT_STORAGE_KEY]).toBe("high");
  });

  it("saves the selected reasoning effort", () => {
    const storage = createTestStorage();

    saveAgentReasoningEffort("xhigh", storage);

    expect(storage.values[AGENT_REASONING_EFFORT_STORAGE_KEY]).toBe("xhigh");
  });
});
