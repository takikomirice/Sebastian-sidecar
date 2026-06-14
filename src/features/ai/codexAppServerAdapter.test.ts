import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCodexAppServerAdapter } from "./codexAppServerAdapter";

const tauriCoreMock = vi.hoisted(() => ({
  invoke: vi.fn()
}));

vi.mock("@tauri-apps/api/core", () => tauriCoreMock);

describe("createCodexAppServerAdapter", () => {
  beforeEach(() => {
    tauriCoreMock.invoke.mockReset();
  });

  it("sends the composed AGENT prompt to the codex_agent_turn command", async () => {
    tauriCoreMock.invoke.mockResolvedValue("問い候補:\n- 光合成はなぜ起こるか。");
    const adapter = createCodexAppServerAdapter();

    await expect(
      adapter.createAgentResponse({
        mode: "question",
        prompt: "composeAgentPrompt output",
        userInput: "光合成の問いを作って"
      })
    ).resolves.toContain("光合成");

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("codex_agent_turn", {
      effort: "high",
      prompt: "composeAgentPrompt output"
    });
  });

  it("passes the selected reasoning effort to the codex_agent_turn command", async () => {
    tauriCoreMock.invoke.mockResolvedValue("問い候補:\n- 光合成はなぜ起こるか。");
    const adapter = createCodexAppServerAdapter();

    await adapter.createAgentResponse({
      mode: "question",
      prompt: "composeAgentPrompt output",
      reasoningEffort: "medium",
      userInput: "光合成の問いを作って"
    });

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("codex_agent_turn", {
      effort: "medium",
      prompt: "composeAgentPrompt output"
    });
  });

  it("builds a check-question prompt from memo text", async () => {
    tauriCoreMock.invoke.mockResolvedValue("確認問題: 光合成を説明しなさい。");
    const adapter = createCodexAppServerAdapter();

    await adapter.createCheckQuestion("光合成");

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("codex_agent_turn", {
      effort: "high",
      prompt: expect.stringContaining("光合成")
    });
  });

  it("throws a short user-facing message when the command fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    tauriCoreMock.invoke.mockRejectedValue(new Error("raw stderr details"));
    const adapter = createCodexAppServerAdapter();

    try {
      await expect(
        adapter.createAgentResponse({
          mode: "research",
          prompt: "prompt",
          userInput: "調査相談"
        })
      ).rejects.toThrow("Codex App Serverに接続できませんでした。");
    } finally {
      consoleError.mockRestore();
    }
  });

  it("preserves the user-facing message returned by the Tauri command", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    tauriCoreMock.invoke.mockRejectedValue(
      "Codex App Serverに接続できませんでした。\ncodex CLIがインストール済みか、ログイン済みかを確認してください。\n診断ボタンで検出状況を確認できます。"
    );
    const adapter = createCodexAppServerAdapter();

    try {
      await expect(
        adapter.createAgentResponse({
          mode: "research",
          prompt: "prompt",
          userInput: "調査相談"
        })
      ).rejects.toThrow("診断ボタンで検出状況を確認できます。");
    } finally {
      consoleError.mockRestore();
    }
  });
});
