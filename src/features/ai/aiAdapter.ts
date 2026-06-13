import type { AgentMode } from "../agent/agentTypes";
import type { CodexReasoningEffort } from "./agentReasoningEffort";

export type AgentResponseInput = {
  mode: AgentMode;
  prompt: string;
  reasoningEffort?: CodexReasoningEffort;
  userInput: string;
};

export type AiAdapter = {
  createCheckQuestion: (memo: string) => Promise<string>;
  createAgentResponse: (input: AgentResponseInput) => Promise<string>;
};

// Keep this adapter boundary so AGENT can swap mock and real implementations.
export const createMockAiAdapter = (): AiAdapter => ({
  async createCheckQuestion(memo) {
    const topic = memo.trim() || "今日の授業内容";
    return `確認問題: ${topic}について、本文中の根拠を一つ挙げて説明しなさい。\n解答例: 重要語句と因果関係に触れて説明できていればよい。`;
  },
  async createAgentResponse({ mode, userInput }) {
    const topic = userInput.trim() || "今日の授業内容";

    if (mode === "transform") {
      return `変換案:\n- 基礎: ${topic}について、重要語句を一つ使って説明する。\n- 標準: ${topic}の理由を、根拠を含めて説明する。\n- 発展: ${topic}を別の単元や身近な現象と結び付けて考える。`;
    }

    if (mode === "research") {
      return `調査相談:\n- まず教科書の該当範囲と用語を確認する。\n- ${topic}について、一次情報・公的資料・論文の順で根拠を探す。\n- 授業プリントには問いと確認観点だけを短く残す。`;
    }

    return `問い候補:\n- ${topic}について、なぜそうなるのかを根拠とともに説明する。\n- ${topic}で生徒がつまずきやすい点を一つ選び、理由を考える。\n- ${topic}を身近な現象に置き換えると、どのように説明できるか。`;
  }
});
