import { describe, expect, it } from "vitest";
import { createMockAiAdapter } from "./aiAdapter";

describe("mock aiAdapter", () => {
  it("returns a dummy check question using the memo text", async () => {
    const adapter = createMockAiAdapter();

    await expect(adapter.createCheckQuestion("鎌倉幕府の成立")).resolves.toContain("鎌倉幕府の成立");
  });

  it("returns an AGENT response using the composed prompt and mode", async () => {
    const adapter = createMockAiAdapter();

    await expect(
      adapter.createAgentResponse({
        mode: "question",
        prompt: "光合成の問いを作って",
        userInput: "光合成の問いを作って"
      })
    ).resolves.toContain("光合成");
  });
});
