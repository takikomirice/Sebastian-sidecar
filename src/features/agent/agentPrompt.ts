import type { AgentMessage, AgentMessageRole } from "./agentTypes";

export const SEBASTIAN_AGENT_INSTRUCTIONS = [
  "あなたは高校理科教員の授業準備を補助するAGENTです。",
  "Wordを置き換えるのではなく、教員がWordでプリントを作る横で、問い立て・変換・調査相談を支援します。",
  "説明文の代筆より、問いの候補出しを優先してください。",
  "最終判断は教員が行います。",
  "出力はコピーしやすく、短く、授業プリントに使いやすい形にしてください。"
].join("\n");

export type AgentPromptInput = {
  profileInstructions: string;
  materialSetInstructions: string;
  conversationMessages?: AgentMessage[];
  userInput: string;
};

const RECENT_CONVERSATION_MESSAGE_LIMIT = 10;
const CONVERSATION_HISTORY_CHAR_LIMIT = 4000;

const section = (title: string, body: string): string => `## ${title}\n${body.trim()}`;

const formatRole = (role: AgentMessageRole): string => {
  if (role === "assistant") {
    return "Assistant";
  }

  if (role === "user") {
    return "User";
  }

  return "System";
};

const formatConversationHistory = (messages: AgentMessage[] | undefined): string => {
  if (!messages || messages.length === 0) {
    return "";
  }

  const recentMessages = messages
    .filter((message) => (message.role === "user" || message.role === "assistant") && message.content.trim().length > 0)
    .slice(-RECENT_CONVERSATION_MESSAGE_LIMIT);
  const lines = recentMessages.map((message) => `${formatRole(message.role)}: ${message.content.trim()}`);
  const formatted = lines.join("\n");

  if (formatted.length <= CONVERSATION_HISTORY_CHAR_LIMIT) {
    return formatted;
  }

  return formatted.slice(formatted.length - CONVERSATION_HISTORY_CHAR_LIMIT).trimStart();
};

export const composeAgentPrompt = ({
  profileInstructions,
  materialSetInstructions,
  conversationMessages,
  userInput
}: AgentPromptInput): string => {
  const sections = [section("Sebastian fixed instructions", SEBASTIAN_AGENT_INSTRUCTIONS)];
  const trimmedProfile = profileInstructions.trim();
  const trimmedMaterialSetInstructions = materialSetInstructions.trim();
  const conversationHistory = formatConversationHistory(conversationMessages);

  if (trimmedMaterialSetInstructions.length > 0) {
    sections.push(section("教材セット指示", trimmedMaterialSetInstructions));
  }

  if (trimmedProfile.length > 0) {
    sections.push(section("Butler / Agent profile", trimmedProfile));
  }

  if (conversationHistory.length > 0) {
    sections.push(section("同じチャット内の会話履歴", conversationHistory));
  }

  sections.push(section("User input", userInput));
  return sections.join("\n\n");
};

export const loadAgentProfileInstructions = (): string => "";
