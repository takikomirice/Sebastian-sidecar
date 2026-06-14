import { invoke } from "@tauri-apps/api/core";
import type { AiAdapter } from "./aiAdapter";
import type { CodexReasoningEffort } from "./agentReasoningEffort";

const CODEX_AGENT_ERROR =
  "Codex App Serverに接続できませんでした。\ncodex CLIがインストール済みか、ログイン済みかを確認してください。\n診断ボタンで検出状況を確認できます。";
const DEFAULT_CODEX_REASONING_EFFORT: CodexReasoningEffort = "high";

const getUserFacingCodexErrorMessage = (error: unknown): string => {
  if (typeof error === "string" && error.trim()) {
    return error;
  }

  return CODEX_AGENT_ERROR;
};

const createCheckQuestionPrompt = (memo: string): string => {
  const topic = memo.trim() || "今日の授業内容";

  return [
    "あなたは高校理科教員の授業準備を補助するAGENTです。",
    "ファイル編集やシェルコマンド実行は行わず、質問への回答だけを行ってください。",
    "出力は短くコピーしやすい形にしてください。",
    "",
    `次の内容について、授業プリントに貼りやすい確認問題を1つ作ってください: ${topic}`
  ].join("\n");
};

const requestCodexAgentTurn = async (
  prompt: string,
  effort: CodexReasoningEffort = DEFAULT_CODEX_REASONING_EFFORT
): Promise<string> => {
  try {
    return await invoke<string>("codex_agent_turn", { effort, prompt });
  } catch (error) {
    console.error("Failed to request Codex App Server.", error);
    throw new Error(getUserFacingCodexErrorMessage(error));
  }
};

export const createCodexAppServerAdapter = (): AiAdapter => ({
  async createCheckQuestion(memo) {
    return requestCodexAgentTurn(createCheckQuestionPrompt(memo));
  },
  async createAgentResponse({ prompt, reasoningEffort }) {
    return requestCodexAgentTurn(prompt, reasoningEffort);
  }
});
