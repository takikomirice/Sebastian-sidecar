import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTauriDocumentFileSystemAdapter } from "./documentFileSystemAdapter";

const tauriCoreMock = vi.hoisted(() => ({
  convertFileSrc: vi.fn((filePath: string) => `asset://${filePath}`),
  invoke: vi.fn(),
  isTauri: vi.fn()
}));

vi.mock("@tauri-apps/api/core", () => tauriCoreMock);

describe("documentFileSystemAdapter", () => {
  beforeEach(() => {
    tauriCoreMock.convertFileSrc.mockClear();
    tauriCoreMock.invoke.mockReset();
    tauriCoreMock.isTauri.mockReset();
  });

  it("normalizes Tauri modifiedAt values to ISO strings", async () => {
    tauriCoreMock.isTauri.mockReturnValue(true);
    tauriCoreMock.invoke.mockResolvedValue([
      {
        id: "C:\\Docs\\lesson.pdf",
        fileName: "lesson.pdf",
        filePath: "C:\\Docs\\lesson.pdf",
        parentPath: "C:\\Docs",
        parentFolderName: "Docs",
        extension: ".pdf",
        modifiedAt: 1781222400000,
        kind: "document"
      }
    ]);
    const adapter = createTauriDocumentFileSystemAdapter();

    await expect(adapter.scanDocumentFolder("C:\\Docs")).resolves.toMatchObject([
      { modifiedAt: "2026-06-12T00:00:00.000Z" }
    ]);
  });

  it("opens a document by delegating the file path to the Tauri command", async () => {
    tauriCoreMock.isTauri.mockReturnValue(true);
    tauriCoreMock.invoke.mockResolvedValue(undefined);
    const adapter = createTauriDocumentFileSystemAdapter();

    await adapter.openDocumentFile("C:\\Docs\\lesson.pdf");

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("open_document_file", {
      filePath: "C:\\Docs\\lesson.pdf"
    });
  });

  it("surfaces Tauri command failures when opening a document fails", async () => {
    tauriCoreMock.isTauri.mockReturnValue(true);
    tauriCoreMock.invoke.mockRejectedValue(new Error("open failed"));
    const adapter = createTauriDocumentFileSystemAdapter();

    await expect(adapter.openDocumentFile("C:\\Docs\\lesson.pdf")).rejects.toThrow("open failed");
  });

  it("lists docx images by delegating the file path to the Tauri command", async () => {
    tauriCoreMock.isTauri.mockReturnValue(true);
    tauriCoreMock.invoke.mockResolvedValue([
      {
        id: "word/media/image1.png",
        fileName: "image1.png",
        mediaPath: "word/media/image1.png",
        previewFilePath: "C:\\Temp\\image1.png"
      }
    ]);
    const adapter = createTauriDocumentFileSystemAdapter();

    await expect(adapter.listDocxImages("C:\\Docs\\lesson.docx")).resolves.toEqual([
      {
        id: "word/media/image1.png",
        fileName: "image1.png",
        mediaPath: "word/media/image1.png",
        previewFilePath: "C:\\Temp\\image1.png"
      }
    ]);
    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("list_docx_images", {
      filePath: "C:\\Docs\\lesson.docx"
    });
  });

  it("copies a docx image by delegating the document and media paths to the Tauri command", async () => {
    tauriCoreMock.isTauri.mockReturnValue(true);
    tauriCoreMock.invoke.mockResolvedValue(undefined);
    const adapter = createTauriDocumentFileSystemAdapter();

    await adapter.copyDocxImageToClipboard("C:\\Docs\\lesson.docx", "word/media/image1.png");

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("copy_docx_image_to_clipboard", {
      filePath: "C:\\Docs\\lesson.docx",
      mediaPath: "word/media/image1.png"
    });
  });

  it("converts extracted docx image paths to preview URLs", () => {
    tauriCoreMock.isTauri.mockReturnValue(true);
    const adapter = createTauriDocumentFileSystemAdapter();

    expect(adapter.documentImagePathToPreviewUrl("C:\\Temp\\image1.png")).toBe("asset://C:\\Temp\\image1.png");
  });
});
