import { describe, expect, it } from "vitest";
import { SEBASTIAN_AGENT_INSTRUCTIONS, composeAgentPrompt } from "./agentPrompt";

describe("composeAgentPrompt", () => {
  it("combines Sebastian instructions, profile instructions, and user input in order", () => {
    const prompt = composeAgentPrompt({
      profileInstructions: "追加指示: 高校1年向けにする。",
      materialSetInstructions: "",
      userInput: "光合成の問いを作って"
    });

    expect(prompt).toContain(SEBASTIAN_AGENT_INSTRUCTIONS);
    expect(prompt.indexOf(SEBASTIAN_AGENT_INSTRUCTIONS)).toBeLessThan(prompt.indexOf("追加指示"));
    expect(prompt.indexOf("追加指示")).toBeLessThan(prompt.indexOf("光合成の問いを作って"));
  });

  it("omits an empty profile section while keeping the user input", () => {
    const prompt = composeAgentPrompt({
      profileInstructions: "",
      materialSetInstructions: "",
      userInput: "問いを標準レベルに変換して"
    });

    expect(prompt).toContain("問いを標準レベルに変換して");
    expect(prompt).not.toContain("Butler / Agent profile");
  });

  it("adds selected material set instructions after the fixed instructions", () => {
    const prompt = composeAgentPrompt({
      profileInstructions: "",
      materialSetInstructions: "高校1年生向け。用語は生物基礎範囲に抑える。",
      userInput: "問いを作って"
    });

    expect(prompt).toContain("## 教材セット指示");
    expect(prompt.indexOf(SEBASTIAN_AGENT_INSTRUCTIONS)).toBeLessThan(prompt.indexOf("教材セット指示"));
    expect(prompt.indexOf("教材セット指示")).toBeLessThan(prompt.indexOf("問いを作って"));
  });

  it("includes only recent same-chat conversation history before the current input", () => {
    const prompt = composeAgentPrompt({
      profileInstructions: "",
      materialSetInstructions: "",
      conversationMessages: [
        {
          id: "old-1",
          role: "user",
          content: "古い問い",
          createdAt: "2026-06-24T00:00:00.000Z"
        },
        ...Array.from({ length: 10 }, (_, index) => ({
          id: `recent-${index}`,
          role: index % 2 === 0 ? ("user" as const) : ("assistant" as const),
          content: `直近${index}`,
          createdAt: `2026-06-24T00:${String(index + 1).padStart(2, "0")}:00.000Z`
        }))
      ],
      userInput: "さっきの説明を短くして"
    });

    expect(prompt).toContain("## 同じチャット内の会話履歴");
    expect(prompt).not.toContain("古い問い");
    expect(prompt).toContain("User: 直近0");
    expect(prompt).toContain("Assistant: 直近9");
    expect(prompt.indexOf("同じチャット内の会話履歴")).toBeLessThan(prompt.indexOf("さっきの説明を短くして"));
  });
});
