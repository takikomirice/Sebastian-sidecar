import { describe, expect, it, vi } from "vitest";
import { createNavigatorClipboardAdapter } from "./clipboardAdapter";

describe("clipboardAdapter", () => {
  it("writes text through the provided clipboard dependency", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const adapter = createNavigatorClipboardAdapter({ writeText });

    await adapter.writeText("Word に貼り付ける本文");

    expect(writeText).toHaveBeenCalledWith("Word に貼り付ける本文");
  });
});
