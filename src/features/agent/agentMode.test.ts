import { describe, expect, it } from "vitest";
import { getNextAppMode, isModeSwitchShortcut } from "./agentMode";

describe("agent mode switching", () => {
  it("cycles through comments, local search, and AGENT", () => {
    expect(getNextAppMode("comments")).toBe("local");
    expect(getNextAppMode("local")).toBe("agent");
    expect(getNextAppMode("agent")).toBe("comments");
  });

  it("detects Ctrl+Tab as the mode switch shortcut", () => {
    expect(isModeSwitchShortcut({ ctrlKey: true, key: "Tab" })).toBe(true);
    expect(isModeSwitchShortcut({ ctrlKey: false, key: "Tab" })).toBe(false);
    expect(isModeSwitchShortcut({ ctrlKey: true, key: "Enter" })).toBe(false);
  });
});
