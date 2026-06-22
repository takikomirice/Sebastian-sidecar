export type AgentMessageRole = "user" | "assistant" | "system";

export type AgentMessage = {
  id: string;
  role: AgentMessageRole;
  content: string;
  createdAt: string;
};

export type AgentThread = {
  id: string;
  title: string;
  messages: AgentMessage[];
  answerDraft: string;
  instructions: string;
  createdAt: string;
  updatedAt: string;
};

export type AgentMode = "question" | "transform" | "research";

export type AppMode = "comments" | "local" | "agent";
