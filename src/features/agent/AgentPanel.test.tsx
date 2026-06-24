import { fireEvent, render, screen } from "@testing-library/react";
import { createRef, type ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { AgentPanel } from "./AgentPanel";
import type { AgentThread } from "./agentTypes";

const thread: AgentThread = {
  id: "thread-1",
  materialSetId: "set-bio",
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
  isWorkPanelExpanded: false,
  artifacts: [],
  onAdapterKindChange: vi.fn(),
  onAnswerChange: vi.fn(),
  onAdoptArtifact: vi.fn(),
  onCloseThreadMenu: vi.fn(),
  onCommitThreadTitle: vi.fn(),
  onCreateThread: vi.fn(),
  onDeleteThread: vi.fn(),
  onDiscardArtifact: vi.fn(),
  onOpenArtifactFolder: vi.fn(),
  onGetAppDiagnostics: vi.fn(),
  onReviseArtifact: vi.fn(),
  onInputChange: vi.fn(),
  onOpenAppDataDir: vi.fn(),
  onReasoningEffortChange: vi.fn(),
  onRenameThread: vi.fn(),
  onRestartFromArtifactSource: vi.fn(),
  onRunDiagnostics: vi.fn(),
  onSend: vi.fn(),
  onThreadMenuToggle: vi.fn(),
  onThreadSelect: vi.fn(),
  onThreadTitleDraftChange: vi.fn(),
  onToggleWorkPanel: vi.fn(),
  getArtifactPreviewUrl: (artifact) => `asset://${artifact.outputFilePath}`,
  reasoningEffort: "high",
  status: "準備完了",
  threadTitleDraft: "",
  threads: [thread],
  workState: {
    summary: "待機中",
    status: "idle",
    steps: []
  },
  ...overrides
});

describe("AgentPanel", () => {
  it("keeps SQLite details out of the normal AGENT screen and shows them only in diagnostics", async () => {
    const onGetAppDiagnostics = vi.fn();
    render(
      <AgentPanel
        {...createProps({
          appDiagnostics: {
            appVersion: "0.1.7",
            productName: "Sebastian",
            identifier: "jp.local.sebastian",
            appDataDir: "C:\\Users\\teacher\\AppData\\Roaming\\jp.local.sebastian",
            sqliteDatabasePath: "C:\\Users\\teacher\\AppData\\Roaming\\jp.local.sebastian\\sebastian.sqlite",
            sqliteDatabaseExists: true,
            appMetaReadable: true,
            appMetaError: null
          },
          onGetAppDiagnostics
        })}
      />
    );

    expect(screen.queryByRole("group", { name: "データ保存先" })).not.toBeInTheDocument();
    expect(screen.queryByText("sebastian.sqlite")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "アプリ診断" }));

    expect(onGetAppDiagnostics).toHaveBeenCalled();
    expect(screen.getByRole("group", { name: "診断情報" })).toBeInTheDocument();
    expect(screen.getByText("sebastian.sqlite")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "診断情報を閉じる" }));

    expect(screen.queryByRole("group", { name: "診断情報" })).not.toBeInTheDocument();
    expect(screen.queryByText("sebastian.sqlite")).not.toBeInTheDocument();
  });

  it("toggles app diagnostics from the app diagnostics icon", () => {
    render(<AgentPanel {...createProps()} />);

    fireEvent.click(screen.getByRole("button", { name: "アプリ診断" }));
    expect(screen.getByRole("group", { name: "診断情報" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "アプリ診断" }));
    expect(screen.queryByRole("group", { name: "診断情報" })).not.toBeInTheDocument();
  });

  it("shows a trash icon for each chat row and requests deletion for that chat", () => {
    const onDeleteThread = vi.fn();
    render(
      <AgentPanel
        {...createProps({
          isThreadMenuOpen: true,
          onDeleteThread,
          threads: [
            thread,
            {
              ...thread,
              id: "thread-2",
              title: "削除するチャット"
            }
          ]
        })}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "チャットを削除: 削除するチャット" }));

    expect(onDeleteThread).toHaveBeenCalledWith("thread-2");
  });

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

  it("shows expandable work status and generated image actions", () => {
    const onToggleWorkPanel = vi.fn();
    const onReviseArtifact = vi.fn();
    render(
      <AgentPanel
        {...createProps({
          isWorkPanelExpanded: true,
          onReviseArtifact,
          onToggleWorkPanel,
          workState: {
            summary: "✓ 完了 生成画像を保存しました",
            status: "done",
            steps: [
              { id: "received", label: "添付画像を受け取りました", status: "done" },
              { id: "saved", label: "生成画像を保存しました", status: "done" }
            ]
          },
          artifacts: [
            {
              id: "artifact-1",
              chatId: "thread-1",
              sourceFilePath: "C:\\Materials\\cell.png",
              outputFilePath: "C:\\App\\artifacts\\images\\cell-output.png",
              parentArtifactId: null,
              createdAt: "2026-06-24T00:00:00.000Z",
              prompt: "輪郭をはっきり",
              status: "active"
            }
          ]
        })}
      />
    );

    expect(screen.getByRole("group", { name: "作業状況" })).toHaveTextContent("生成画像を保存しました");
    expect(screen.getByRole("img", { name: "cell-output.png" })).toHaveAttribute(
      "src",
      "asset://C:\\App\\artifacts\\images\\cell-output.png"
    );

    fireEvent.click(screen.getByRole("button", { name: "この画像をさらに修正" }));
    expect(onReviseArtifact).toHaveBeenCalledWith(expect.objectContaining({ id: "artifact-1" }));
  });
});
