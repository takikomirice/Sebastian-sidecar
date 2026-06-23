import { fireEvent, render, screen } from "@testing-library/react";
import { createRef, type ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { AgentPanel } from "./AgentPanel";
import type { AgentThread } from "./agentTypes";

const thread: AgentThread = {
  id: "thread-1",
  title: "最初のチャット",
  messages: [],
  answerDraft: "",
  instructions: "",
  createdAt: "2026-06-13T00:00:00.000Z",
  updatedAt: "2026-06-13T00:00:00.000Z"
};

const createProps = (overrides: Partial<ComponentProps<typeof AgentPanel>> = {}): ComponentProps<typeof AgentPanel> => ({
  activeThreadId: thread.id,
  adapterKind: "codex",
  appDiagnostics: null,
  appDiagnosticsError: "",
  answer: "",
  editingThreadId: null,
  error: "",
  input: "光合成の問いを作って",
  inputRef: createRef<HTMLTextAreaElement>(),
  isAdapterSelectEnabled: false,
  isAppDiagnosticsRunning: false,
  isDiagnosticsRunning: false,
  isSending: false,
  isThreadMenuOpen: false,
  onAdapterKindChange: vi.fn(),
  onAnswerChange: vi.fn(),
  onCloseThreadMenu: vi.fn(),
  onCommitThreadTitle: vi.fn(),
  onCreateThread: vi.fn(),
  onDeleteThread: vi.fn(),
  onGetAppDiagnostics: vi.fn(),
  onInputChange: vi.fn(),
  onOpenAppDataDir: vi.fn(),
  onReasoningEffortChange: vi.fn(),
  onRenameThread: vi.fn(),
  onRunDiagnostics: vi.fn(),
  onSend: vi.fn(),
  onThreadContextMenu: vi.fn(),
  onThreadSelect: vi.fn(),
  onThreadTitleDraftChange: vi.fn(),
  reasoningEffort: "high",
  status: "準備完了",
  threadTitleDraft: "",
  threads: [thread],
  ...overrides
});

describe("AgentPanel", () => {
  it("shows a compact pending state while AGENT is thinking", () => {
    render(<AgentPanel {...createProps({ isSending: true, status: "送信中" })} />);

    const sendButton = screen.getByRole("button", { name: "考え中…" });
    const answerField = screen.getByRole("textbox", { name: "AGENT回答" });

    expect(sendButton).toBeDisabled();
    expect(sendButton.querySelector(".agentSpinner")).not.toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Codexが応答を生成しています…");
    expect(answerField).toHaveAttribute("placeholder", "Codexが応答を生成しています…");
    expect(answerField).toHaveAttribute("aria-busy", "true");
  });

  it("does not send again with Ctrl+Enter while AGENT is already sending", () => {
    const onSend = vi.fn();
    render(<AgentPanel {...createProps({ isSending: true, onSend })} />);

    fireEvent.keyDown(screen.getByRole("textbox", { name: "AGENT入力" }), { key: "Enter", ctrlKey: true });

    expect(onSend).not.toHaveBeenCalled();
  });
});
