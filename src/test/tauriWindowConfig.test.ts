import { describe, expect, it } from "vitest";
import tauriConfig from "../../src-tauri/tauri.conf.json";

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === "object" && value !== null && !Array.isArray(value);
};

const readMainWindowConfig = (): Record<string, unknown> => {
  const parsedConfig: unknown = tauriConfig;

  if (!isRecord(parsedConfig)) {
    throw new Error("tauri.conf.json must contain a JSON object");
  }

  const app = parsedConfig.app;
  if (!isRecord(app)) {
    throw new Error("tauri.conf.json must contain app settings");
  }

  const windows = app.windows;
  if (!Array.isArray(windows) || windows.length === 0 || !isRecord(windows[0])) {
    throw new Error("tauri.conf.json must contain at least one window setting");
  }

  return windows[0];
};

describe("Tauri window config", () => {
  it("opens as a fixed-width sidecar window that matches the app frame", () => {
    const windowConfig = readMainWindowConfig();

    expect(windowConfig.width).toBe(420);
    expect(windowConfig.minWidth).toBe(420);
    expect(windowConfig.maxWidth).toBe(420);
    expect(windowConfig.resizable).toBe(false);
  });
});
