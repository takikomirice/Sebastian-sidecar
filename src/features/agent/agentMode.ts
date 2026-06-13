import type { AppMode } from "./agentTypes";

type ModeSwitchShortcutEvent = {
  ctrlKey: boolean;
  key: string;
};

export const getNextAppMode = (mode: AppMode): AppMode => (mode === "local" ? "agent" : "local");

export const isModeSwitchShortcut = (event: ModeSwitchShortcutEvent): boolean =>
  event.ctrlKey && event.key === "Tab";
