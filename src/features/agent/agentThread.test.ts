import { describe, expect, it } from "vitest";
import {
  addAgentMessage,
  createAgentThread,
  deleteAgentThread,
  getLatestAssistantMessage,
  renameAgentThread,
  updateAgentThreadAnswer
} from "./agentThread";

describe("agent thread helpers", () => {
  it("creates a thread and appends user and assistant messages", () => {
    const createdAt = "2026-06-12T10:00:00.000Z";
    const updatedAt = "2026-06-12T10:01:00.000Z";
    const thread = createAgentThread({ id: "thread-1", materialSetId: "set-bio", now: createdAt });
    const withUser = addAgentMessage(thread, {
      id: "message-1",
      role: "user",
      content: "問いを作って",
      now: createdAt
    });
    const withAssistant = addAgentMessage(withUser, {
      id: "message-2",
      role: "assistant",
      content: "問い候補: なぜ温度で反応速度が変わるのか。",
      now: updatedAt
    });

    expect(withAssistant.messages).toHaveLength(2);
    expect(withAssistant.materialSetId).toBe("set-bio");
    expect(withAssistant.updatedAt).toBe(updatedAt);
    expect(getLatestAssistantMessage(withAssistant)?.content).toContain("反応速度");
  });

  it("filters threads by the selected material set", () => {
    const first = createAgentThread({
      id: "thread-1",
      materialSetId: "set-bio",
      now: "2026-06-12T10:00:00.000Z",
      title: "生物"
    });
    const second = createAgentThread({
      id: "thread-2",
      materialSetId: "set-chem",
      now: "2026-06-12T10:00:00.000Z",
      title: "化学"
    });

    expect([first, second].filter((thread) => thread.materialSetId === "set-bio")).toEqual([first]);
  });

  it("stores the editable answer draft on the thread", () => {
    const thread = createAgentThread({
      id: "thread-1",
      materialSetId: "set-bio",
      now: "2026-06-12T10:00:00.000Z"
    });

    const updated = updateAgentThreadAnswer(thread, {
      answerDraft: "編集済みの回答",
      now: "2026-06-12T10:02:00.000Z"
    });

    expect(updated.answerDraft).toBe("編集済みの回答");
    expect(updated.updatedAt).toBe("2026-06-12T10:02:00.000Z");
  });

  it("renames a thread with trimmed text and keeps the old title when blank", () => {
    const thread = createAgentThread({
      id: "thread-1",
      materialSetId: "set-bio",
      title: "生物",
      now: "2026-06-12T10:00:00.000Z"
    });

    expect(renameAgentThread(thread, { title: "  化学 酸化還元  ", now: "2026-06-12T10:01:00.000Z" }).title).toBe(
      "化学 酸化還元"
    );
    expect(renameAgentThread(thread, { title: "   ", now: "2026-06-12T10:01:00.000Z" }).title).toBe("生物");
  });

  it("deletes a thread and selects a neighboring thread", () => {
    const first = createAgentThread({
      id: "thread-1",
      materialSetId: "set-bio",
      now: "2026-06-12T10:00:00.000Z",
      title: "生物"
    });
    const second = createAgentThread({
      id: "thread-2",
      materialSetId: "set-bio",
      now: "2026-06-12T10:00:00.000Z",
      title: "化学"
    });
    const third = createAgentThread({
      id: "thread-3",
      materialSetId: "set-bio",
      now: "2026-06-12T10:00:00.000Z",
      title: "地学"
    });

    const result = deleteAgentThread([first, second, third], "thread-2");

    expect(result.threads.map((thread) => thread.id)).toEqual(["thread-1", "thread-3"]);
    expect(result.nextActiveThreadId).toBe("thread-3");
  });

  it("allows deleting the last thread so callers can create a replacement", () => {
    const thread = createAgentThread({
      id: "thread-1",
      materialSetId: "set-bio",
      now: "2026-06-12T10:00:00.000Z",
      title: "生物"
    });

    const result = deleteAgentThread([thread], "thread-1");

    expect(result.threads).toEqual([]);
    expect(result.nextActiveThreadId).toBeNull();
  });
});
