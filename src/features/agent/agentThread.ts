import type { AgentMessage, AgentMessageRole, AgentThread } from "./agentTypes";

type CreateAgentThreadInput = {
  id: string;
  materialSetId: string;
  now: string;
  title?: string;
};

type AddAgentMessageInput = {
  id: string;
  role: AgentMessageRole;
  content: string;
  now: string;
};

export const createAgentThread = ({ id, materialSetId, now, title = "AGENT" }: CreateAgentThreadInput): AgentThread => ({
  id,
  materialSetId,
  title,
  messages: [],
  answerDraft: "",
  instructions: "",
  createdAt: now,
  updatedAt: now
});

export const addAgentMessage = (thread: AgentThread, input: AddAgentMessageInput): AgentThread => {
  const message: AgentMessage = {
    id: input.id,
    role: input.role,
    content: input.content,
    createdAt: input.now
  };

  return {
    ...thread,
    messages: [...thread.messages, message],
    updatedAt: input.now
  };
};

export const getLatestAssistantMessage = (thread: AgentThread): AgentMessage | null => {
  for (let index = thread.messages.length - 1; index >= 0; index -= 1) {
    const message = thread.messages[index];

    if (message.role === "assistant") {
      return message;
    }
  }

  return null;
};

export const updateAgentThreadAnswer = (
  thread: AgentThread,
  input: {
    answerDraft: string;
    now: string;
  }
): AgentThread => ({
  ...thread,
  answerDraft: input.answerDraft,
  updatedAt: input.now
});

export const renameAgentThread = (
  thread: AgentThread,
  input: {
    title: string;
    now: string;
  }
): AgentThread => {
  const title = input.title.trim();

  if (title.length === 0) {
    return thread;
  }

  return {
    ...thread,
    title,
    updatedAt: input.now
  };
};

export const deleteAgentThread = (
  threads: AgentThread[],
  threadId: string
): {
  threads: AgentThread[];
  nextActiveThreadId: string | null;
} => {
  const currentIndex = threads.findIndex((thread) => thread.id === threadId);

  if (currentIndex < 0) {
    return {
      threads,
      nextActiveThreadId: threads[0]?.id ?? null
    };
  }

  const nextThreads = threads.filter((thread) => thread.id !== threadId);
  const nextActiveThread = nextThreads[Math.min(currentIndex, nextThreads.length - 1)] ?? nextThreads[0] ?? null;

  return {
    threads: nextThreads,
    nextActiveThreadId: nextActiveThread?.id ?? null
  };
};
