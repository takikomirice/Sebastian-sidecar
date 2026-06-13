import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTauriImageFileSystemAdapter } from "./imageFileSystemAdapter";

const tauriCoreMock = vi.hoisted(() => ({
  convertFileSrc: vi.fn((filePath: string) => `asset://${filePath}`),
  invoke: vi.fn(),
  isTauri: vi.fn()
}));

vi.mock("@tauri-apps/api/core", () => tauriCoreMock);

describe("imageFileSystemAdapter", () => {
  beforeEach(() => {
    tauriCoreMock.convertFileSrc.mockClear();
    tauriCoreMock.invoke.mockReset();
    tauriCoreMock.isTauri.mockReset();
  });

  it("copies an image by delegating the file path to the Tauri clipboard command", async () => {
    tauriCoreMock.isTauri.mockReturnValue(true);
    tauriCoreMock.invoke.mockResolvedValue(undefined);
    const adapter = createTauriImageFileSystemAdapter();

    await adapter.copyImageToClipboard("C:\\Images\\photo.jpg");

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("copy_image_to_clipboard", {
      filePath: "C:\\Images\\photo.jpg"
    });
    expect(tauriCoreMock.convertFileSrc).not.toHaveBeenCalled();
  });
});
