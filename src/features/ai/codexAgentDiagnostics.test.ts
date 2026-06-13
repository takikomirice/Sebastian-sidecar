import { beforeEach, describe, expect, it, vi } from "vitest";
import { runCodexAgentDiagnostics } from "./codexAgentDiagnostics";

const tauriCoreMock = vi.hoisted(() => ({
  invoke: vi.fn()
}));

vi.mock("@tauri-apps/api/core", () => tauriCoreMock);

describe("runCodexAgentDiagnostics", () => {
  beforeEach(() => {
    tauriCoreMock.invoke.mockReset();
  });

  it("returns the diagnostics message from the Tauri command", async () => {
    tauriCoreMock.invoke.mockResolvedValue("Codex接続の準備ができています。");

    await expect(runCodexAgentDiagnostics()).resolves.toBe("Codex接続の準備ができています。");
    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("codex_agent_diagnostics");
  });

  it("returns a short message when diagnostics fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    tauriCoreMock.invoke.mockRejectedValue(new Error("raw diagnostics failure"));

    try {
      await expect(runCodexAgentDiagnostics()).resolves.toBe("Codex接続診断に失敗しました。");
    } finally {
      consoleError.mockRestore();
    }
  });
});
