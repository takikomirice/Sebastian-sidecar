import type { AppMode } from "./agentTypes";

type ModeSwitchShortcutEvent = {
  ctrlKey: boolean;
  key: string;
};

const APP_MODE_ORDER: AppMode[] = ["comments", "local", "agent"];

export const getNextAppMode = (mode: AppMode): AppMode => {
  const index = APP_MODE_ORDER.indexOf(mode);
  return APP_MODE_ORDER[(index + 1) % APP_MODE_ORDER.length] ?? "comments";
};

export const isModeSwitchShortcut = (event: ModeSwitchShortcutEvent): boolean =>
  event.ctrlKey && event.key === "Tab";
