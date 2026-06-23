import { FolderOpen, RefreshCw, Send } from "lucide-react";
import type { KeyboardEvent, RefObject } from "react";
import { IconButton } from "../../components/IconButton";
import type { AgentReasoningEffort } from "../ai/agentReasoningEffort";
import { normalizeAgentReasoningEffort } from "../ai/agentReasoningEffort";
import type { AgentAdapterKind } from "../ai/aiAdapterFactory";
import type { AgentThread } from "./agentTypes";

const AGENT_PENDING_MESSAGE = "Codexが応答を生成しています…";
const AGENT_ANSWER_PLACEHOLDER = "ここにAGENTの回答が入ります。編集してコピーできます。";

type AgentPanelProps = {
  adapterKind: AgentAdapterKind;
  appDiagnostics: AppDiagnosticsView | null;
  appDiagnosticsError: string;
  isAdapterSelectEnabled: boolean;
  isAppDiagnosticsRunning: boolean;
  reasoningEffort: AgentReasoningEffort;
  threads: AgentThread[];
  activeThreadId: string;
  editingThreadId: string | null;
  threadTitleDraft: string;
  input: string;
  answer: string;
  isSending: boolean;
  isDiagnosticsRunning: boolean;
  status: string;
  error: string;
  inputRef: RefObject<HTMLTextAreaElement>;
  onAdapterKindChange: (kind: AgentAdapterKind) => void;
  onGetAppDiagnostics: () => void;
  onOpenAppDataDir: () => void;
  onReasoningEffortChange: (effort: AgentReasoningEffort) => void;
  onRunDiagnostics: () => void;
  onThreadSelect: (threadId: string) => void;
  onCreateThread: () => void;
  onThreadTitleDraftChange: (title: string) => void;
  onCommitThreadTitle: () => void;
  onRenameThread: () => void;
  onDeleteThread: () => void;
  onThreadContextMenu: () => void;
  onCloseThreadMenu: () => void;
  onInputChange: (input: string) => void;
  onAnswerChange: (answer: string) => void;
  onSend: () => void;
  isThreadMenuOpen: boolean;
};

export type AppDiagnosticsView = {
  appVersion: string;
  productName: string;
  identifier: string;
  appDataDir: string;
  sqliteDatabasePath: string;
  sqliteDatabaseExists: boolean;
  appMetaReadable: boolean;
  appMetaError: string | null;
};

const getFileNameFromPath = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

export const AgentPanel = ({
  adapterKind,
  appDiagnostics,
  appDiagnosticsError,
  isAdapterSelectEnabled,
  isAppDiagnosticsRunning,
  reasoningEffort,
  threads,
  activeThreadId,
  editingThreadId,
  threadTitleDraft,
  input,
  answer,
  isSending,
  isDiagnosticsRunning,
  status,
  error,
  inputRef,
  onAdapterKindChange,
  onGetAppDiagnostics,
  onOpenAppDataDir,
  onReasoningEffortChange,
  onRunDiagnostics,
  onThreadSelect,
  onCreateThread,
  onThreadTitleDraftChange,
  onCommitThreadTitle,
  onRenameThread,
  onDeleteThread,
  onThreadContextMenu,
  onCloseThreadMenu,
  onInputChange,
  onAnswerChange,
  onSend,
  isThreadMenuOpen
}: AgentPanelProps) => {
  const handleInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.ctrlKey && event.key === "Enter") {
      event.preventDefault();

      if (!isSending) {
        onSend();
      }
    }
  };

  const handleTitleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Enter") {
      event.preventDefault();
      onCommitThreadTitle();
    }
  };
  const answerPlaceholder = isSending ? AGENT_PENDING_MESSAGE : AGENT_ANSWER_PLACEHOLDER;
  const displayedAnswer = isSending ? "" : answer;
  const sendIcon = isSending ? <span aria-hidden="true" className="agentSpinner" /> : <Send size={14} />;
  const statusText = isSending ? AGENT_PENDING_MESSAGE : error || status;

  return (
    <section className="section agentPanel" aria-label="AGENT">
      <div className="agentConnectionBar">
        <strong className="agentConnectionLabel">AGENT / {adapterKind}</strong>
        <div className="agentConnectionControls">
          {isAdapterSelectEnabled ? (
            <>
              <span className="agentInlineLabel">接続先:</span>
              <select
                aria-label="AGENT接続先"
                className="agentAdapterSelect"
                onChange={(event) => onAdapterKindChange(event.target.value === "codex" ? "codex" : "mock")}
                value={adapterKind}
              >
                <option value="mock">mock</option>
                <option value="codex">codex</option>
              </select>
            </>
          ) : null}
          <button
            className="button agentDiagnosticsButton"
            disabled={adapterKind !== "codex" || isDiagnosticsRunning}
            onClick={onRunDiagnostics}
            type="button"
          >
            {isDiagnosticsRunning ? "診断中" : "診断"}
          </button>
        </div>
      </div>

      <div className="agentThreadControl">
        {editingThreadId ? (
          <input
            aria-label="チャット名"
            autoFocus
            className="agentThreadNameInput"
            onBlur={onCommitThreadTitle}
            onChange={(event) => onThreadTitleDraftChange(event.target.value)}
            onKeyDown={handleTitleKeyDown}
            value={threadTitleDraft}
          />
        ) : (
          <select
            aria-label="AGENTチャット"
            className="agentThreadSelect"
            onChange={(event) => {
              if (event.target.value === "__new__") {
                onCreateThread();
                return;
              }

              onThreadSelect(event.target.value);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              onThreadContextMenu();
            }}
            value={activeThreadId}
          >
            <option value="__new__">新チャットを作成</option>
            {threads.map((thread) => (
              <option key={thread.id} value={thread.id}>
                {thread.title}
              </option>
            ))}
          </select>
        )}
        {isThreadMenuOpen ? (
          <div className="agentThreadMenu" role="menu">
            <button onClick={onRenameThread} role="menuitem" type="button">
              名前の変更
            </button>
            <button disabled={threads.length <= 1} onClick={onDeleteThread} role="menuitem" type="button">
              チャットの削除
            </button>
            <button onClick={onCloseThreadMenu} role="menuitem" type="button">
              閉じる
            </button>
          </div>
        ) : null}
      </div>

      <div aria-label="データ保存先" className="appDiagnosticsPanel" role="group">
        <div className="appDiagnosticsHeader">
          <strong>データ保存先</strong>
          <div className="appDiagnosticsActions">
            <button
              className="button appDiagnosticsButton"
              disabled={isAppDiagnosticsRunning}
              onClick={onGetAppDiagnostics}
              type="button"
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>{isAppDiagnosticsRunning ? "確認中" : "確認"}</span>
            </button>
            <button className="button appDiagnosticsButton" onClick={onOpenAppDataDir} type="button">
              <FolderOpen size={13} aria-hidden="true" />
              <span>フォルダを開く</span>
            </button>
          </div>
        </div>
        {appDiagnostics ? (
          <dl className="appDiagnosticsDetails">
            <div>
              <dt>version</dt>
              <dd>{appDiagnostics.appVersion}</dd>
            </div>
            <div>
              <dt>SQLite</dt>
              <dd>
                <span>{getFileNameFromPath(appDiagnostics.sqliteDatabasePath)}</span>
                <span className="appDiagnosticsPath">{appDiagnostics.sqliteDatabasePath}</span>
              </dd>
            </div>
            <div>
              <dt>DB</dt>
              <dd>{appDiagnostics.sqliteDatabaseExists ? "DBあり" : "DBなし"}</dd>
            </div>
          </dl>
        ) : null}
        {appDiagnosticsError ? <p className="appDiagnosticsError">{appDiagnosticsError}</p> : null}
      </div>

      <label className="agentInputLabel">
        入力
        <textarea
          aria-label="AGENT入力"
          onChange={(event) => onInputChange(event.target.value)}
          onKeyDown={handleInputKeyDown}
          placeholder="相談内容を短く入力"
          ref={inputRef}
          rows={4}
          value={input}
        />
      </label>

      <div className="agentFooter">
        <IconButton
          disabled={isSending || input.trim().length === 0}
          icon={sendIcon}
          label={isSending ? "考え中…" : "送信"}
          onClick={onSend}
          variant="primary"
        />
        <select
          aria-label="推論強度"
          className="agentReasoningSelect"
          onChange={(event) => onReasoningEffortChange(normalizeAgentReasoningEffort(event.target.value))}
          value={reasoningEffort}
        >
          <option value="low">low</option>
          <option value="mid">mid</option>
          <option value="high">high</option>
          <option value="xhigh">xhigh</option>
        </select>
        <span className="agentStatus" role="status">
          {statusText}
        </span>
      </div>

      <label className="agentAnswerLabel">
        回答
        <textarea
          aria-busy={isSending}
          aria-label="AGENT回答"
          className="agentAnswerTextarea"
          onChange={(event) => onAnswerChange(event.target.value)}
          placeholder={answerPlaceholder}
          readOnly={isSending}
          rows={12}
          value={displayedAnswer}
        />
      </label>
    </section>
  );
};
