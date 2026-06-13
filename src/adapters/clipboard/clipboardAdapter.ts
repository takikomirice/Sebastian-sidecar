import { writeText as writeTauriClipboardText } from "@tauri-apps/plugin-clipboard-manager";

type ClipboardLike = {
  writeText: (text: string) => Promise<void>;
};

export type ClipboardAdapter = {
  writeText: (text: string) => Promise<void>;
};

export const createNavigatorClipboardAdapter = (clipboard: ClipboardLike): ClipboardAdapter => ({
  writeText(text) {
    return clipboard.writeText(text);
  }
});

export const createDefaultClipboardAdapter = (): ClipboardAdapter => ({
  async writeText(text) {
    try {
      await writeTauriClipboardText(text);
      return;
    } catch {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        return;
      }
    }

    throw new Error("Clipboard API is not available.");
  }
});
