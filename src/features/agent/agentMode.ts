import type { AppMode } from "./agentTypes";

export type ShortcutDirection = "previous" | "next";

type AppModeSwitchShortcutEvent = {
  altKey: boolean;
  ctrlKey: boolean;
  isComposing?: boolean;
  key: string;
  metaKey: boolean;
};

const APP_MODE_ORDER: AppMode[] = ["comments", "local", "agent"];

export const getAdjacentAppMode = (mode: AppMode, direction: ShortcutDirection): AppMode => {
  const index = APP_MODE_ORDER.indexOf(mode);
  const normalizedIndex = index >= 0 ? index : 0;
  const offset = direction === "next" ? 1 : -1;
  const nextIndex = (normalizedIndex + offset + APP_MODE_ORDER.length) % APP_MODE_ORDER.length;

  return APP_MODE_ORDER[nextIndex] ?? "comments";
};

export const isAppModeSwitchShortcut = (event: AppModeSwitchShortcutEvent): boolean =>
  event.altKey &&
  !event.ctrlKey &&
  !event.metaKey &&
  !event.isComposing &&
  (event.key === "ArrowLeft" || event.key === "ArrowRight");
