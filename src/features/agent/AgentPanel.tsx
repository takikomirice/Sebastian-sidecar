import {
  Check,
  ChevronDown,
  Database,
  Edit3,
  FolderOpen,
  Image as ImageIcon,
  Minimize2,
  Plus,
  RotateCcw,
  Send,
  Stethoscope,
  Trash2,
  Wand2,
  X
} from "lucide-react";
import { useState, type KeyboardEvent, type RefObject } from "react";
import { IconButton } from "../../components/IconButton";
import type { AgentArtifact } from "./agentArtifactsRepository";
import type { AgentReasoningEffort } from "../ai/agentReasoningEffort";
import { normalizeAgentReasoningEffort } from "../ai/agentReasoningEffort";
import type { AgentAdapterKind } from "../ai/aiAdapterFactory";
import type { AgentThread, AgentWorkState, AgentWorkStep } from "./agentTypes";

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
  isWorkPanelExpanded: boolean;
  workState: AgentWorkState;
  artifacts: AgentArtifact[];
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
  onDeleteThread: (threadId: string) => void;
  onThreadMenuToggle: () => void;
  onCloseThreadMenu: () => void;
  onInputChange: (input: string) => void;
  onAnswerChange: (answer: string) => void;
  onSend: () => void;
  onToggleWorkPanel: () => void;
  onReviseArtifact: (artifact: AgentArtifact) => void;
  onRestartFromArtifactSource: (artifact: AgentArtifact) => void;
  onAdoptArtifact: (artifact: AgentArtifact) => void;
  onDiscardArtifact: (artifact: AgentArtifact) => void;
  onOpenArtifactFolder: (artifact: AgentArtifact) => void;
  getArtifactPreviewUrl: (artifact: AgentArtifact) => string;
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

const getWorkStepPrefix = (step: AgentWorkStep): string => {
  if (step.status === "done") {
    return "✓";
  }

  if (step.status === "active") {
    return "▶";
  }

  if (step.status === "error") {
    return "!";
  }

  return "・";
};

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
  isWorkPanelExpanded,
  workState,
  artifacts,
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
  onThreadMenuToggle,
  onCloseThreadMenu,
  onInputChange,
  onAnswerChange,
  onSend,
  onToggleWorkPanel,
  onReviseArtifact,
  onRestartFromArtifactSource,
  onAdoptArtifact,
  onDiscardArtifact,
  onOpenArtifactFolder,
  getArtifactPreviewUrl,
  isThreadMenuOpen
}: AgentPanelProps) => {
  const [isAppDiagnosticsVisible, setIsAppDiagnosticsVisible] = useState(false);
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
  const activeThreadTitle = threads.find((thread) => thread.id === activeThreadId)?.title ?? "チャットなし";
  const handleAppDiagnosticsClick = (): void => {
    if (isAppDiagnosticsVisible) {
      setIsAppDiagnosticsVisible(false);
      return;
    }

    setIsAppDiagnosticsVisible(true);
    onGetAppDiagnostics();
  };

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
          <IconButton
            disabled={adapterKind !== "codex" || isDiagnosticsRunning}
            icon={<Stethoscope size={14} />}
            iconOnly
            label={isDiagnosticsRunning ? "Codex診断中" : "Codex診断"}
            onClick={onRunDiagnostics}
          />
          <IconButton
            disabled={isAppDiagnosticsRunning}
            icon={<Database size={14} />}
            iconOnly
            label={isAppDiagnosticsRunning ? "アプリ診断中" : "アプリ診断"}
            onClick={handleAppDiagnosticsClick}
          />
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
          <div className="agentThreadToolbar">
            <button
              aria-expanded={isThreadMenuOpen}
              aria-haspopup="listbox"
              aria-label="AGENTチャット"
              className="agentThreadDropdownButton"
              onClick={onThreadMenuToggle}
              title="AGENTチャット"
              type="button"
            >
              <span>{activeThreadTitle}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            <IconButton icon={<Plus size={14} />} iconOnly label="新チャット" onClick={onCreateThread} />
            <IconButton
              disabled={!activeThreadId}
              icon={<Edit3 size={14} />}
              iconOnly
              label="チャット名を変更"
              onClick={onRenameThread}
            />
          </div>
        )}
        {isThreadMenuOpen ? (
          <div aria-label="AGENTチャット一覧" className="agentThreadMenu" role="listbox">
            {threads.map((thread) => (
              <div className="agentThreadMenuRow" key={thread.id}>
                <button
                  aria-selected={thread.id === activeThreadId}
                  className="agentThreadOption"
                  onClick={() => {
                    onThreadSelect(thread.id);
                    onCloseThreadMenu();
                  }}
                  role="option"
                  type="button"
                >
                  {thread.title}
                </button>
                <IconButton
                  className="agentThreadDeleteButton"
                  icon={<Trash2 size={13} />}
                  iconOnly
                  label={`チャットを削除: ${thread.title}`}
                  onClick={() => onDeleteThread(thread.id)}
                  variant="danger"
                />
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {isAppDiagnosticsVisible ? (
        <div aria-label="診断情報" className="appDiagnosticsPanel" role="group">
          <div className="appDiagnosticsHeader">
            <strong>診断情報</strong>
            <div className="appDiagnosticsActions">
              <IconButton
                disabled={isAppDiagnosticsRunning}
                icon={<Database size={13} />}
                label={isAppDiagnosticsRunning ? "確認中" : "再確認"}
                onClick={onGetAppDiagnostics}
              />
              <IconButton
                icon={<X size={13} />}
                iconOnly
                label="診断情報を閉じる"
                onClick={() => setIsAppDiagnosticsVisible(false)}
              />
              <IconButton icon={<FolderOpen size={13} />} label="フォルダを開く" onClick={onOpenAppDataDir} />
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
      ) : null}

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

      <div className={`agentWorkPanel ${workState.status}`} aria-label="作業状況" role="group">
        <div className="agentWorkSummary">
          <span>{workState.summary}</span>
          <button
            aria-expanded={isWorkPanelExpanded}
            className="button iconOnlyButton agentWorkToggle"
            onClick={onToggleWorkPanel}
            title={isWorkPanelExpanded ? "最小化" : "展開"}
            type="button"
          >
            {isWorkPanelExpanded ? <Minimize2 size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
          </button>
        </div>
        {isWorkPanelExpanded ? (
          <ol className="agentWorkSteps">
            {workState.steps.map((step) => (
              <li className={step.status} key={step.id}>
                <span aria-hidden="true">{getWorkStepPrefix(step)}</span>
                <span>{step.label}</span>
              </li>
            ))}
          </ol>
        ) : null}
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
      {artifacts.length > 0 ? (
        <div className="agentArtifactsPanel" aria-label="生成画像">
          {artifacts.map((artifact) => (
            <article className="agentArtifactCard" key={artifact.id}>
              <div className="agentArtifactPreview">
                <img alt={getFileNameFromPath(artifact.outputFilePath)} src={getArtifactPreviewUrl(artifact)} />
              </div>
              <div className="agentArtifactDetails">
                <div>
                  <strong>
                    <ImageIcon size={14} aria-hidden="true" />
                    {getFileNameFromPath(artifact.outputFilePath)}
                  </strong>
                  <span>{artifact.prompt}</span>
                </div>
                <div className="agentArtifactActions">
                  <IconButton
                    icon={<Wand2 size={13} />}
                    label="この画像をさらに修正"
                    onClick={() => onReviseArtifact(artifact)}
                  />
                  <IconButton
                    icon={<RotateCcw size={13} />}
                    label="元画像からやり直す"
                    onClick={() => onRestartFromArtifactSource(artifact)}
                  />
                  <IconButton icon={<Check size={13} />} label="採用" onClick={() => onAdoptArtifact(artifact)} />
                  <IconButton
                    icon={<Trash2 size={13} />}
                    label="破棄"
                    onClick={() => onDiscardArtifact(artifact)}
                    variant="danger"
                  />
                  <IconButton
                    icon={<FolderOpen size={13} />}
                    label="フォルダを開く"
                    onClick={() => onOpenArtifactFolder(artifact)}
                  />
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
};
