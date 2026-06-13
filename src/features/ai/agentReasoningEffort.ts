export type AgentReasoningEffort = "low" | "mid" | "high" | "xhigh";

export type CodexReasoningEffort = "low" | "medium" | "high" | "xhigh";

export type AgentReasoningEffortStorage = Pick<Storage, "getItem" | "setItem">;

export const AGENT_REASONING_EFFORT_STORAGE_KEY = "sebastian.agent.reasoningEffort";

export const normalizeAgentReasoningEffort = (
  value: string | null | undefined
): AgentReasoningEffort => {
  if (value === "low" || value === "mid" || value === "high" || value === "xhigh") {
    return value;
  }

  return "high";
};

export const toCodexEffort = (effort: AgentReasoningEffort): CodexReasoningEffort =>
  effort === "mid" ? "medium" : effort;

const getBrowserStorage = (): AgentReasoningEffortStorage | null => {
  if (typeof window === "undefined") {
    return null;
  }

  return window.localStorage;
};

export const saveAgentReasoningEffort = (
  effort: AgentReasoningEffort,
  storage: AgentReasoningEffortStorage | null = getBrowserStorage()
): void => {
  if (!storage) {
    return;
  }

  try {
    storage.setItem(AGENT_REASONING_EFFORT_STORAGE_KEY, effort);
  } catch (error) {
    console.warn("Failed to save AGENT reasoning effort.", error);
  }
};

export const getInitialAgentReasoningEffort = (
  storage: AgentReasoningEffortStorage | null = getBrowserStorage()
): AgentReasoningEffort => {
  if (!storage) {
    return "high";
  }

  try {
    const storedEffort = storage.getItem(AGENT_REASONING_EFFORT_STORAGE_KEY);
    const normalizedEffort = normalizeAgentReasoningEffort(storedEffort);

    if (storedEffort !== null && storedEffort !== normalizedEffort) {
      saveAgentReasoningEffort("high", storage);
    }

    return normalizedEffort;
  } catch (error) {
    console.warn("Failed to read AGENT reasoning effort.", error);
    return "high";
  }
};
