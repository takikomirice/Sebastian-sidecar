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
});
