import { describe, expect, it } from "vitest";
import { getAdjacentAppMode, isAppModeSwitchShortcut } from "./agentMode";

describe("agent mode switching", () => {
  it("cycles through comments, local search, and AGENT in both directions", () => {
    expect(getAdjacentAppMode("comments", "next")).toBe("local");
    expect(getAdjacentAppMode("local", "next")).toBe("agent");
    expect(getAdjacentAppMode("agent", "next")).toBe("comments");
    expect(getAdjacentAppMode("comments", "previous")).toBe("agent");
    expect(getAdjacentAppMode("agent", "previous")).toBe("local");
    expect(getAdjacentAppMode("local", "previous")).toBe("comments");
  });

  it("detects Alt+ArrowLeft and Alt+ArrowRight as mode switch shortcuts", () => {
    expect(isAppModeSwitchShortcut({ altKey: true, ctrlKey: false, metaKey: false, key: "ArrowRight" })).toBe(true);
    expect(isAppModeSwitchShortcut({ altKey: true, ctrlKey: false, metaKey: false, key: "ArrowLeft" })).toBe(true);
    expect(isAppModeSwitchShortcut({ altKey: false, ctrlKey: true, metaKey: false, key: "Tab" })).toBe(false);
    expect(isAppModeSwitchShortcut({ altKey: true, ctrlKey: false, metaKey: false, key: "ArrowDown" })).toBe(false);
    expect(
      isAppModeSwitchShortcut({ altKey: true, ctrlKey: false, metaKey: false, isComposing: true, key: "ArrowRight" })
    ).toBe(false);
  });
});
