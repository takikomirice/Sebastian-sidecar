import { invoke } from "@tauri-apps/api/core";

const CODEX_AGENT_DIAGNOSTICS_ERROR = "Codex接続診断に失敗しました。";

export const runCodexAgentDiagnostics = async (): Promise<string> => {
  try {
    return await invoke<string>("codex_agent_diagnostics");
  } catch (error) {
    console.error("Failed to run Codex AGENT diagnostics.", error);
    return CODEX_AGENT_DIAGNOSTICS_ERROR;
  }
};
