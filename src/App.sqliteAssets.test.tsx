import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sampleImage = {
  id: "C:\\Images\\photo-a.jpg",
  fileName: "photo-a.jpg",
  filePath: "C:\\Images\\photo-a.jpg",
  parentPath: "C:\\Images",
  parentFolderName: "Images",
  extension: ".jpg",
  modifiedAt: "2026-06-12T00:00:00.000Z",
  size: 128,
  kind: "image"
};

const commonImage = {
  ...sampleImage,
  id: "C:\\CommonImages\\map.jpg",
  fileName: "map.jpg",
  filePath: "C:\\CommonImages\\map.jpg",
  parentPath: "C:\\CommonImages",
  parentFolderName: "CommonImages"
};

const sampleDocument = {
  id: "C:\\BioDocs\\photosynthesis.pdf",
  fileName: "photosynthesis.pdf",
  filePath: "C:\\BioDocs\\photosynthesis.pdf",
  parentPath: "C:\\BioDocs",
  parentFolderName: "BioDocs",
  extension: ".pdf",
  modifiedAt: "2026-06-12T00:00:00.000Z",
  size: 256,
  kind: "document"
};

const sampleDocxDocument = {
  ...sampleDocument,
  id: "C:\\BioDocs\\cell-respiration.docx",
  fileName: "cell-respiration.docx",
  filePath: "C:\\BioDocs\\cell-respiration.docx",
  extension: ".docx"
};

const commonDocument = {
  ...sampleDocument,
  id: "C:\\CommonDocs\\exam.pdf",
  fileName: "exam.pdf",
  filePath: "C:\\CommonDocs\\exam.pdf",
  parentPath: "C:\\CommonDocs",
  parentFolderName: "CommonDocs"
};

const commonDocxDocument = {
  ...sampleDocxDocument,
  id: "C:\\CommonDocs\\common-lesson.docx",
  fileName: "common-lesson.docx",
  filePath: "C:\\CommonDocs\\common-lesson.docx",
  parentPath: "C:\\CommonDocs",
  parentFolderName: "CommonDocs"
};

const sampleDocumentText = {
  assetId: sampleDocxDocument.id,
  filePath: sampleDocxDocument.filePath,
  extractedText: "細胞呼吸では、グルコースが分解され、ATPが合成されます。",
  extractedAt: "2026-06-14T01:00:00.000Z",
  sourceModifiedAt: sampleDocxDocument.modifiedAt,
  sourceSize: sampleDocxDocument.size,
  status: "ready",
  errorMessage: null
};

const failedDocumentText = {
  ...sampleDocumentText,
  extractedText: "",
  status: "failed",
  errorMessage: "docx zipを読み込めませんでした"
};

const sampleDocxImage = {
  id: "word/media/image1.png",
  fileName: "image1.png",
  mediaPath: "word/media/image1.png",
  previewFilePath: "C:\\Temp\\sebastian-docx-media\\image1.png"
};

const sampleSqliteFolder = (kind: "image" | "document", path: string) => ({
  id: `${kind}:${path}`,
  kind,
  path,
  addedAt: "2026-06-12T00:00:00.000Z",
  updatedAt: "2026-06-12T00:00:00.000Z"
});

const createIndexedImages = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    ...sampleImage,
    id: `C:\\Images\\Browse\\image-${index}.jpg`,
    fileName: `image-${index}.jpg`,
    filePath: `C:\\Images\\Browse\\image-${index}.jpg`,
    parentPath: "C:\\Images\\Browse",
    parentFolderName: "Browse",
    modifiedAt: new Date(Date.UTC(2026, 5, index + 1)).toISOString()
  }));

const createIndexedDocuments = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    ...sampleDocument,
    id: `C:\\BioDocs\\Browse\\lesson-${index}.pdf`,
    fileName: `lesson-${index}.pdf`,
    filePath: `C:\\BioDocs\\Browse\\lesson-${index}.pdf`,
    parentPath: "C:\\BioDocs\\Browse",
    parentFolderName: "Browse",
    modifiedAt: new Date(Date.UTC(2026, 5, index + 1)).toISOString()
  }));

const createBrowseInvoke = (options: {
  imageFolders?: unknown[];
  documentFolders?: unknown[];
  imageAssets?: unknown[];
  documentAssets?: unknown[];
  documentTexts?: unknown[];
}): ReturnType<typeof vi.fn> =>
  vi.fn((command: string, args?: { kind?: string }) => {
    if (command === "sqlite_get_app_meta") {
      return Promise.resolve("2026-06-14T00:00:00.000Z");
    }

    if (command === "sqlite_list_asset_folders" && args?.kind === "image") {
      return Promise.resolve(options.imageFolders ?? []);
    }

    if (command === "sqlite_list_asset_folders" && args?.kind === "document") {
      return Promise.resolve(options.documentFolders ?? []);
    }

    if (command === "sqlite_list_asset_folders") {
      return Promise.resolve([]);
    }

    if (command === "sqlite_list_assets" && args?.kind === "image") {
      return Promise.resolve(options.imageAssets ?? []);
    }

    if (command === "sqlite_list_assets" && args?.kind === "document") {
      return Promise.resolve(options.documentAssets ?? []);
    }

    if (command === "sqlite_list_document_texts") {
      return Promise.resolve(options.documentTexts ?? []);
    }

    if (command === "sqlite_list_parts" || command === "sqlite_list_material_sets") {
      return Promise.resolve([]);
    }

    if (command === "sqlite_get_setting") {
      return Promise.resolve(null);
    }

    return Promise.resolve(undefined);
  });

const bioMaterialSet = {
  id: "set-bio",
  name: "生物基礎",
  description: "",
  agentInstructions: "",
  createdAt: "2026-06-12T00:00:00.000Z",
  updatedAt: "2026-06-12T00:00:00.000Z",
  lastUsedAt: "2026-06-12T00:00:00.000Z"
};

const importSqliteApp = async (invoke: ReturnType<typeof vi.fn>) => {
  vi.resetModules();
  vi.doMock("@tauri-apps/api/core", () => ({
    convertFileSrc: vi.fn((filePath: string) => `asset://${filePath}`),
    invoke,
    isTauri: vi.fn(() => true)
  }));
  vi.doMock("@tauri-apps/plugin-clipboard-manager", () => ({
    writeText: vi.fn(() => Promise.reject(new Error("clipboard plugin unavailable in test")))
  }));

  return import("./App");
};

const setupDocumentPreviewInvoke = (
  documentTextRecords: unknown[],
  docxImages: unknown[] = []
): ReturnType<typeof vi.fn> =>
  vi.fn((command: string, args?: { kind?: string }) => {
    if (command === "sqlite_get_app_meta") {
      return Promise.resolve("2026-06-14T00:00:00.000Z");
    }

    if (command === "sqlite_list_asset_folders" && args?.kind === "document") {
      return Promise.resolve([
        {
          id: "document:C:\\BioDocs",
          kind: "document",
          path: "C:\\BioDocs",
          addedAt: "2026-06-12T00:00:00.000Z",
          updatedAt: "2026-06-12T00:00:00.000Z"
        }
      ]);
    }

    if (command === "sqlite_list_asset_folders") {
      return Promise.resolve([]);
    }

    if (command === "sqlite_list_assets") {
      return Promise.resolve(args?.kind === "document" ? [sampleDocxDocument] : []);
    }

    if (command === "sqlite_list_document_texts") {
      return Promise.resolve(documentTextRecords);
    }

    if (command === "list_docx_images") {
      return Promise.resolve(docxImages);
    }

    if (command === "copy_docx_image_to_clipboard" || command === "open_document_file") {
      return Promise.resolve(undefined);
    }

    if (command === "sqlite_list_parts" || command === "sqlite_list_material_sets") {
      return Promise.resolve([]);
    }

    if (command === "sqlite_get_setting") {
      return Promise.resolve(null);
    }

    return Promise.resolve(undefined);
  });

describe("App SQLite asset loading", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.doUnmock("@tauri-apps/api/core");
    vi.doUnmock("@tauri-apps/plugin-clipboard-manager");
  });

  it("shows extracted docx body text in the document preview without exposing the full path", async () => {
    const invoke = setupDocumentPreviewInvoke([sampleDocumentText]);
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });

    const preview = screen.getByRole("heading", { name: "プレビュー" }).closest("section");
    if (!(preview instanceof HTMLElement)) {
      throw new Error("preview section should exist");
    }

    expect(await within(preview).findByRole("heading", { name: "cell-respiration.docx" })).toBeInTheDocument();
    expect(within(preview).getByText("BioDocs")).toBeInTheDocument();
    expect(within(preview).getByText(".docx")).toBeInTheDocument();
    expect(within(preview).getByText("本文抽出済み")).toBeInTheDocument();
    const docxBodyPreview = within(preview).getByText("細胞呼吸では、グルコースが分解され、ATPが合成されます。");
    expect(docxBodyPreview).toBeInTheDocument();
    expect(docxBodyPreview).toHaveClass("bodyPreview", "docxBodyPreview");
    expect(within(preview).queryByText("C:\\BioDocs\\cell-respiration.docx")).not.toBeInTheDocument();
  });

  it("copies extracted docx body text from the preview", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi.fn().mockResolvedValue(undefined)
      }
    });
    const invoke = setupDocumentPreviewInvoke([sampleDocumentText]);
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });
    await screen.findByText("本文抽出済み");

    fireEvent.click(screen.getByRole("button", { name: "コピー" }));

    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(sampleDocumentText.extractedText)
    );
  });

  it("highlights docx query terms in the preview without changing copied body text", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi.fn().mockResolvedValue(undefined)
      }
    });
    const invoke = setupDocumentPreviewInvoke([sampleDocumentText]);
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });
    await screen.findByText("本文抽出済み");

    fireEvent.change(screen.getByRole("textbox", { name: "候補検索" }), {
      target: { value: "グルコース ATP" }
    });

    expect(await screen.findByRole("button", { name: "文書候補: cell-respiration.docx" })).toBeInTheDocument();
    const highlightedTerms = Array.from(document.querySelectorAll("mark.queryHighlight")).map(
      (element) => element.textContent
    );
    expect(highlightedTerms).toContain("グルコース");
    expect(highlightedTerms).toContain("ATP");

    fireEvent.click(screen.getByRole("button", { name: "コピー" }));

    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(sampleDocumentText.extractedText)
    );
  });

  it("does not crash and falls back to path copy for an unindexed docx", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi.fn().mockResolvedValue(undefined)
      }
    });
    const invoke = setupDocumentPreviewInvoke([]);
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });

    expect(await screen.findByText("本文未索引")).toBeInTheDocument();
    expect(screen.getByText("docx本文はまだ索引されていません。再読込してください。")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "コピー" }));

    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(sampleDocxDocument.filePath));
  });

  it("does not crash and falls back to path copy for a failed docx extraction", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi.fn().mockResolvedValue(undefined)
      }
    });
    const invoke = setupDocumentPreviewInvoke([failedDocumentText]);
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });

    expect(await screen.findByText("本文抽出失敗")).toBeInTheDocument();
    expect(screen.getByText("docx zipを読み込めませんでした")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "コピー" }));

    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(sampleDocxDocument.filePath));
  });

  it("shows docx images and copies a selected docx image through the OS clipboard command", async () => {
    const invoke = setupDocumentPreviewInvoke([sampleDocumentText], [sampleDocxImage]);
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });

    expect(await screen.findByRole("img", { name: "image1.png" })).toHaveAttribute(
      "src",
      "asset://C:\\Temp\\sebastian-docx-media\\image1.png"
    );
    const docxBodyPreview = screen.getByText("細胞呼吸では、グルコースが分解され、ATPが合成されます。");
    const docxImageList = screen.getByRole("img", { name: "image1.png" }).closest(".docxImageList");
    expect(docxBodyPreview).toHaveClass("docxBodyPreview");
    expect(docxImageList).toBeInstanceOf(HTMLElement);
    expect(docxImageList).not.toBe(docxBodyPreview);

    const copyImageButton = screen.getByRole("button", { name: "画像をコピー: image1.png" });
    expect(copyImageButton).toHaveClass("iconOnlyButton");
    expect(copyImageButton).not.toHaveTextContent("画像をコピー");
    fireEvent.click(copyImageButton);

    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("copy_docx_image_to_clipboard", {
        filePath: sampleDocxDocument.filePath,
        mediaPath: "word/media/image1.png"
      })
    );
    expect(screen.getByRole("button", { name: "コピーしました" })).toBeInTheDocument();
  });

  it("keeps the external-app document preview for PDF selections", async () => {
    const invoke = vi.fn((command: string, args?: { kind?: string }) => {
      if (command === "sqlite_get_app_meta") {
        return Promise.resolve("2026-06-14T00:00:00.000Z");
      }

      if (command === "sqlite_list_asset_folders" && args?.kind === "document") {
        return Promise.resolve([
          {
            id: "document:C:\\BioDocs",
            kind: "document",
            path: "C:\\BioDocs",
            addedAt: "2026-06-12T00:00:00.000Z",
            updatedAt: "2026-06-12T00:00:00.000Z"
          }
        ]);
      }

      if (command === "sqlite_list_asset_folders") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_assets") {
        return Promise.resolve(args?.kind === "document" ? [sampleDocument] : []);
      }

      if (command === "sqlite_list_document_texts") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_parts" || command === "sqlite_list_material_sets") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_get_setting") {
        return Promise.resolve(null);
      }

      return Promise.resolve(undefined);
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });

    expect(await screen.findByText("PDFは外部アプリで開いて確認できます。")).toBeInTheDocument();
    expect(screen.getByText("PDFは外部アプリで開いて確認できます。")).not.toHaveClass("docxBodyPreview");
    expect(screen.queryByText("本文未索引")).not.toBeInTheDocument();
    expect(screen.queryByText("docx内画像")).not.toBeInTheDocument();
  });

  it("does not scan registered image folders during normal startup and explains that assets are not indexed yet", async () => {
    const invoke = vi.fn((command: string, args?: { kind?: string; folderPath?: string }) => {
      if (command === "sqlite_get_app_meta") {
        return Promise.resolve("2026-06-14T00:00:00.000Z");
      }

      if (command === "sqlite_list_asset_folders" && args?.kind === "image") {
        return Promise.resolve([
          {
            id: "image:C:\\Images",
            kind: "image",
            path: "C:\\Images",
            addedAt: "2026-06-12T00:00:00.000Z",
            updatedAt: "2026-06-12T00:00:00.000Z"
          }
        ]);
      }

      if (command === "sqlite_list_asset_folders") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_assets") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_document_texts") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_parts" || command === "sqlite_list_material_sets") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_get_setting") {
        return Promise.resolve(null);
      }

      return Promise.resolve(undefined);
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);

    expect(await screen.findByText("候補はまだ索引されていません。再読込してください。")).toBeInTheDocument();
    expect(invoke).toHaveBeenCalledWith("sqlite_list_assets", { kind: "image" });
    expect(invoke.mock.calls.some(([command]) => command === "scan_image_folder")).toBe(false);
  });

  it("scans all registered image folders only when the reload button is clicked with all material sets selected", async () => {
    const invoke = vi.fn((command: string, args?: { kind?: string; folderPath?: string }) => {
      if (command === "sqlite_get_app_meta") {
        return Promise.resolve("2026-06-14T00:00:00.000Z");
      }

      if (command === "sqlite_list_asset_folders" && args?.kind === "image") {
        return Promise.resolve([
          {
            id: "image:C:\\Images",
            kind: "image",
            path: "C:\\Images",
            addedAt: "2026-06-12T00:00:00.000Z",
            updatedAt: "2026-06-12T00:00:00.000Z"
          },
          {
            id: "image:C:\\CommonImages",
            kind: "image",
            path: "C:\\CommonImages",
            addedAt: "2026-06-12T00:00:00.000Z",
            updatedAt: "2026-06-12T00:00:00.000Z"
          }
        ]);
      }

      if (command === "sqlite_list_asset_folders") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_assets") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_document_texts") {
        return Promise.resolve([]);
      }

      if (command === "scan_image_folder") {
        return Promise.resolve(args?.folderPath === "C:\\Images" ? [sampleImage] : [commonImage]);
      }

      if (command === "sqlite_list_parts" || command === "sqlite_list_material_sets") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_get_setting") {
        return Promise.resolve(null);
      }

      return Promise.resolve(undefined);
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    expect(await screen.findByText("候補はまだ索引されていません。再読込してください。")).toBeInTheDocument();
    expect(invoke.mock.calls.some(([command]) => command === "scan_image_folder")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "再読込" }));

    expect(await screen.findByRole("button", { name: "画像候補: photo-a.jpg" })).toBeInTheDocument();
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("scan_image_folder", { folderPath: "C:\\Images" }));
    expect(invoke).toHaveBeenCalledWith("scan_image_folder", { folderPath: "C:\\CommonImages" });
    expect(invoke).toHaveBeenCalledWith("sqlite_replace_assets", {
      kind: "image",
      assets: [commonImage, sampleImage],
      indexedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/)
    });
  });

  it("scans only the selected material set image folders when images are reloaded", async () => {
    const invoke = vi.fn((command: string, args?: { key?: string; kind?: string; materialSetId?: string; folderPath?: string }) => {
      if (command === "sqlite_get_app_meta") {
        return Promise.resolve("2026-06-14T00:00:00.000Z");
      }

      if (command === "sqlite_get_setting") {
        return Promise.resolve(args?.key === "sebastian.materialSets.lastSelectedId" ? "set-bio" : null);
      }

      if (command === "sqlite_list_material_sets") {
        return Promise.resolve([bioMaterialSet]);
      }

      if (command === "sqlite_list_material_set_folders") {
        return Promise.resolve(args?.materialSetId === "set-bio"
          ? [
              {
                id: "image:C:\\BioImages",
                kind: "image",
                path: "C:\\BioImages",
                addedAt: "2026-06-12T00:00:00.000Z",
                updatedAt: "2026-06-12T00:00:00.000Z"
              }
            ]
          : []);
      }

      if (command === "sqlite_list_material_set_part_ids") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_asset_folders" && args?.kind === "image") {
        return Promise.resolve([
          {
            id: "image:C:\\BioImages",
            kind: "image",
            path: "C:\\BioImages",
            addedAt: "2026-06-12T00:00:00.000Z",
            updatedAt: "2026-06-12T00:00:00.000Z"
          },
          {
            id: "image:C:\\CommonImages",
            kind: "image",
            path: "C:\\CommonImages",
            addedAt: "2026-06-12T00:00:00.000Z",
            updatedAt: "2026-06-12T00:00:00.000Z"
          }
        ]);
      }

      if (command === "sqlite_list_asset_folders") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_assets") {
        return Promise.resolve([sampleImage, commonImage]);
      }

      if (command === "sqlite_list_document_texts") {
        return Promise.resolve([]);
      }

      if (command === "scan_image_folder") {
        return Promise.resolve(args?.folderPath === "C:\\BioImages" ? [sampleImage] : [commonImage]);
      }

      if (command === "sqlite_list_parts") {
        return Promise.resolve([]);
      }

      return Promise.resolve(undefined);
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "教材セット" })).toHaveValue("set-bio"));

    fireEvent.click(screen.getByRole("button", { name: "再読込" }));

    await waitFor(() => expect(invoke).toHaveBeenCalledWith("scan_image_folder", { folderPath: "C:\\BioImages" }));
    expect(invoke.mock.calls.some(([command, args]) =>
      command === "scan_image_folder" && args?.folderPath === "C:\\CommonImages"
    )).toBe(false);
  });

  it("scans only the selected material set document folders when documents are reloaded", async () => {
    const invoke = vi.fn((command: string, args?: { key?: string; kind?: string; materialSetId?: string; folderPath?: string }) => {
      if (command === "sqlite_get_app_meta") {
        return Promise.resolve("2026-06-14T00:00:00.000Z");
      }

      if (command === "sqlite_get_setting") {
        return Promise.resolve(args?.key === "sebastian.materialSets.lastSelectedId" ? "set-bio" : null);
      }

      if (command === "sqlite_list_material_sets") {
        return Promise.resolve([bioMaterialSet]);
      }

      if (command === "sqlite_list_material_set_folders") {
        return Promise.resolve(args?.materialSetId === "set-bio"
          ? [
              {
                id: "document:C:\\BioDocs",
                kind: "document",
                path: "C:\\BioDocs",
                addedAt: "2026-06-12T00:00:00.000Z",
                updatedAt: "2026-06-12T00:00:00.000Z"
              }
            ]
          : []);
      }

      if (command === "sqlite_list_material_set_part_ids") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_asset_folders" && args?.kind === "document") {
        return Promise.resolve([
          {
            id: "document:C:\\BioDocs",
            kind: "document",
            path: "C:\\BioDocs",
            addedAt: "2026-06-12T00:00:00.000Z",
            updatedAt: "2026-06-12T00:00:00.000Z"
          },
          {
            id: "document:C:\\CommonDocs",
            kind: "document",
            path: "C:\\CommonDocs",
            addedAt: "2026-06-12T00:00:00.000Z",
            updatedAt: "2026-06-12T00:00:00.000Z"
          }
        ]);
      }

      if (command === "sqlite_list_asset_folders") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_assets") {
        return Promise.resolve(args?.kind === "document" ? [sampleDocument, commonDocument] : []);
      }

      if (command === "sqlite_list_document_texts") {
        return Promise.resolve([]);
      }

      if (command === "scan_document_folder") {
        return Promise.resolve(args?.folderPath === "C:\\BioDocs" ? [sampleDocxDocument] : [commonDocxDocument]);
      }

      if (command === "sqlite_refresh_document_texts_for_folders") {
        return Promise.resolve([sampleDocumentText]);
      }

      if (command === "sqlite_list_parts") {
        return Promise.resolve([]);
      }

      return Promise.resolve(undefined);
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "教材セット" })).toHaveValue("set-bio"));
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });

    fireEvent.click(screen.getByRole("button", { name: "再読込" }));

    await waitFor(() => expect(invoke).toHaveBeenCalledWith("scan_document_folder", { folderPath: "C:\\BioDocs" }));
    expect(invoke.mock.calls.some(([command, args]) =>
      command === "scan_document_folder" && args?.folderPath === "C:\\CommonDocs"
    )).toBe(false);
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("sqlite_refresh_document_texts_for_folders", {
        folderPaths: ["C:\\BioDocs"],
        assets: [sampleDocxDocument],
        extractedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/)
      })
    );
    expect(invoke.mock.calls.some(([command]) => command === "sqlite_refresh_document_texts")).toBe(false);
    expect(invoke.mock.calls.some(([command]) => command === "sqlite_extract_document_text")).toBe(false);
  });

  it("scans all registered document folders and refreshes all document texts when all material sets are selected", async () => {
    const invoke = vi.fn((command: string, args?: { kind?: string; folderPath?: string }) => {
      if (command === "sqlite_get_app_meta") {
        return Promise.resolve("2026-06-14T00:00:00.000Z");
      }

      if (command === "sqlite_list_asset_folders" && args?.kind === "document") {
        return Promise.resolve([
          {
            id: "document:C:\\BioDocs",
            kind: "document",
            path: "C:\\BioDocs",
            addedAt: "2026-06-12T00:00:00.000Z",
            updatedAt: "2026-06-12T00:00:00.000Z"
          },
          {
            id: "document:C:\\CommonDocs",
            kind: "document",
            path: "C:\\CommonDocs",
            addedAt: "2026-06-12T00:00:00.000Z",
            updatedAt: "2026-06-12T00:00:00.000Z"
          }
        ]);
      }

      if (command === "sqlite_list_asset_folders") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_assets") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_document_texts") {
        return Promise.resolve([]);
      }

      if (command === "scan_document_folder") {
        return Promise.resolve(args?.folderPath === "C:\\BioDocs" ? [sampleDocxDocument] : [commonDocxDocument]);
      }

      if (command === "sqlite_refresh_document_texts") {
        return Promise.resolve([sampleDocumentText]);
      }

      if (command === "sqlite_list_parts" || command === "sqlite_list_material_sets") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_get_setting") {
        return Promise.resolve(null);
      }

      return Promise.resolve(undefined);
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });
    await screen.findByText("候補はまだ索引されていません。再読込してください。");

    fireEvent.click(screen.getByRole("button", { name: "再読込" }));

    await waitFor(() => expect(invoke).toHaveBeenCalledWith("scan_document_folder", { folderPath: "C:\\BioDocs" }));
    expect(invoke).toHaveBeenCalledWith("scan_document_folder", { folderPath: "C:\\CommonDocs" });
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("sqlite_refresh_document_texts", {
        assets: [sampleDocxDocument, commonDocxDocument],
        extractedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/)
      })
    );
    expect(invoke.mock.calls.some(([command]) => command === "sqlite_refresh_document_texts_for_folders")).toBe(false);
    expect(invoke.mock.calls.some(([command]) => command === "sqlite_extract_document_text")).toBe(false);
  });

  it("searches stored docx body text during normal document search without scanning folders", async () => {
    const invoke = vi.fn((command: string, args?: { kind?: string }) => {
      if (command === "sqlite_get_app_meta") {
        return Promise.resolve("2026-06-14T00:00:00.000Z");
      }

      if (command === "sqlite_list_asset_folders" && args?.kind === "document") {
        return Promise.resolve([
          {
            id: "document:C:\\BioDocs",
            kind: "document",
            path: "C:\\BioDocs",
            addedAt: "2026-06-12T00:00:00.000Z",
            updatedAt: "2026-06-12T00:00:00.000Z"
          }
        ]);
      }

      if (command === "sqlite_list_asset_folders") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_assets") {
        return Promise.resolve(args?.kind === "document" ? [sampleDocxDocument] : []);
      }

      if (command === "sqlite_list_document_texts") {
        return Promise.resolve([sampleDocumentText]);
      }

      if (command === "sqlite_list_parts" || command === "sqlite_list_material_sets") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_get_setting") {
        return Promise.resolve(null);
      }

      return Promise.resolve(undefined);
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });
    fireEvent.change(screen.getByRole("textbox", { name: "候補検索" }), { target: { value: "グルコース" } });

    expect(await screen.findByRole("button", { name: "文書候補: cell-respiration.docx" })).toBeInTheDocument();
    const bodyTextContainers = Array.from(document.querySelectorAll(".resultSnippet, .bodyPreview")).filter(
      (element) => element.textContent === sampleDocumentText.extractedText
    );
    expect(bodyTextContainers.length).toBeGreaterThan(0);
    expect(invoke).toHaveBeenCalledWith("sqlite_list_document_texts");
    expect(invoke.mock.calls.some(([command]) => command === "scan_document_folder")).toBe(false);
  });

  it("explains that docx body search needs reload when docx text is not indexed", async () => {
    const invoke = vi.fn((command: string, args?: { kind?: string }) => {
      if (command === "sqlite_get_app_meta") {
        return Promise.resolve("2026-06-14T00:00:00.000Z");
      }

      if (command === "sqlite_list_asset_folders" && args?.kind === "document") {
        return Promise.resolve([
          {
            id: "document:C:\\BioDocs",
            kind: "document",
            path: "C:\\BioDocs",
            addedAt: "2026-06-12T00:00:00.000Z",
            updatedAt: "2026-06-12T00:00:00.000Z"
          }
        ]);
      }

      if (command === "sqlite_list_asset_folders") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_assets") {
        return Promise.resolve(args?.kind === "document" ? [sampleDocxDocument] : []);
      }

      if (command === "sqlite_list_document_texts") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_parts" || command === "sqlite_list_material_sets") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_get_setting") {
        return Promise.resolve(null);
      }

      return Promise.resolve(undefined);
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });
    fireEvent.change(screen.getByRole("textbox", { name: "候補検索" }), { target: { value: "グルコース" } });

    expect(await screen.findByText("docx本文はまだ索引されていません。再読込してください。")).toBeInTheDocument();
  });

  it("limits docx body search to documents linked to the selected material set", async () => {
    const invoke = vi.fn((command: string, args?: { key?: string; kind?: string; materialSetId?: string }) => {
      if (command === "sqlite_get_app_meta") {
        return Promise.resolve("2026-06-14T00:00:00.000Z");
      }

      if (command === "sqlite_get_setting") {
        return Promise.resolve(args?.key === "sebastian.materialSets.lastSelectedId" ? "set-bio" : null);
      }

      if (command === "sqlite_list_material_sets") {
        return Promise.resolve([bioMaterialSet]);
      }

      if (command === "sqlite_list_material_set_folders") {
        return Promise.resolve(args?.materialSetId === "set-bio"
          ? [
              {
                id: "document:C:\\BioDocs",
                kind: "document",
                path: "C:\\BioDocs",
                addedAt: "2026-06-12T00:00:00.000Z",
                updatedAt: "2026-06-12T00:00:00.000Z"
              }
            ]
          : []);
      }

      if (command === "sqlite_list_material_set_part_ids") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_asset_folders" && args?.kind === "document") {
        return Promise.resolve([
          {
            id: "document:C:\\BioDocs",
            kind: "document",
            path: "C:\\BioDocs",
            addedAt: "2026-06-12T00:00:00.000Z",
            updatedAt: "2026-06-12T00:00:00.000Z"
          },
          {
            id: "document:C:\\CommonDocs",
            kind: "document",
            path: "C:\\CommonDocs",
            addedAt: "2026-06-12T00:00:00.000Z",
            updatedAt: "2026-06-12T00:00:00.000Z"
          }
        ]);
      }

      if (command === "sqlite_list_asset_folders") {
        return Promise.resolve([]);
      }

      if (command === "sqlite_list_assets") {
        return Promise.resolve(args?.kind === "document" ? [sampleDocxDocument, commonDocxDocument] : []);
      }

      if (command === "sqlite_list_document_texts") {
        return Promise.resolve([
          sampleDocumentText,
          {
            ...sampleDocumentText,
            assetId: commonDocxDocument.id,
            filePath: commonDocxDocument.filePath,
            extractedText: "共通資料にもグルコースという語があります。"
          }
        ]);
      }

      if (command === "sqlite_list_parts") {
        return Promise.resolve([]);
      }

      return Promise.resolve(undefined);
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "教材セット" })).toHaveValue("set-bio"));
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });
    fireEvent.change(screen.getByRole("textbox", { name: "候補検索" }), { target: { value: "グルコース" } });

    expect(await screen.findByRole("button", { name: "文書候補: cell-respiration.docx" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "文書候補: common-lesson.docx" })).not.toBeInTheDocument();
  });

  it("lists indexed images for an empty query and loads more than the initial browse page", async () => {
    const indexedImages = createIndexedImages(105);
    const invoke = createBrowseInvoke({
      imageFolders: [sampleSqliteFolder("image", "C:\\Images")],
      imageAssets: indexedImages
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);

    expect(await screen.findByRole("button", { name: "画像候補: image-0.jpg" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "画像候補: image-104.jpg" })).not.toBeInTheDocument();
    const initialCount = screen.getByText("105件中100件を表示");
    const loadMoreButton = screen.getByRole("button", { name: "さらに表示" });
    expect(initialCount).toBeInTheDocument();
    expect(loadMoreButton.compareDocumentPosition(initialCount)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(invoke.mock.calls.some(([command]) => command === "scan_image_folder")).toBe(false);

    fireEvent.click(loadMoreButton);

    expect(await screen.findByRole("button", { name: "画像候補: image-104.jpg" })).toBeInTheDocument();
    expect(screen.getByText("105件中105件を表示")).toBeInTheDocument();
  });

  it("loads more than the initial image search page when the query has matches", async () => {
    const indexedImages = createIndexedImages(105);
    const invoke = createBrowseInvoke({
      imageFolders: [sampleSqliteFolder("image", "C:\\Images")],
      imageAssets: indexedImages
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    fireEvent.change(screen.getByRole("textbox", { name: "候補検索" }), { target: { value: "image" } });

    expect(await screen.findByRole("button", { name: "画像候補: image-0.jpg" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "画像候補: image-104.jpg" })).not.toBeInTheDocument();
    expect(screen.getByText("105件中100件を表示")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "さらに表示" }));

    expect(await screen.findByRole("button", { name: "画像候補: image-104.jpg" })).toBeInTheDocument();
    expect(screen.getByText("105件中105件を表示")).toBeInTheDocument();
  });

  it("lists indexed documents for an empty query", async () => {
    const invoke = createBrowseInvoke({
      documentFolders: [sampleSqliteFolder("document", "C:\\BioDocs")],
      documentAssets: [sampleDocument, sampleDocxDocument],
      documentTexts: [sampleDocumentText]
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });

    expect(await screen.findByRole("button", { name: "文書候補: photosynthesis.pdf" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "文書候補: cell-respiration.docx" })).toBeInTheDocument();
    expect(invoke.mock.calls.some(([command]) => command === "scan_document_folder")).toBe(false);
  });

  it("loads more than the initial document search page when the query has matches", async () => {
    const indexedDocuments = createIndexedDocuments(105);
    const invoke = createBrowseInvoke({
      documentFolders: [sampleSqliteFolder("document", "C:\\BioDocs")],
      documentAssets: indexedDocuments
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });
    fireEvent.change(screen.getByRole("textbox", { name: "候補検索" }), { target: { value: "lesson" } });

    expect(await screen.findByRole("button", { name: "文書候補: lesson-0.pdf" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "文書候補: lesson-104.pdf" })).not.toBeInTheDocument();
    expect(screen.getByText("105件中100件を表示")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "さらに表示" }));

    expect(await screen.findByRole("button", { name: "文書候補: lesson-104.pdf" })).toBeInTheDocument();
    expect(screen.getByText("105件中105件を表示")).toBeInTheDocument();
  });

  it("filters browse results by folder and searches within the selected folder", async () => {
    const biologyImage = {
      ...sampleImage,
      id: "C:\\Materials\\Biology\\cell.jpg",
      fileName: "cell.jpg",
      filePath: "C:\\Materials\\Biology\\cell.jpg",
      parentPath: "C:\\Materials\\Biology",
      parentFolderName: "Biology"
    };
    const biologyDiagram = {
      ...sampleImage,
      id: "C:\\Materials\\Biology\\organ.png",
      fileName: "organ-cell.png",
      filePath: "C:\\Materials\\Biology\\Diagrams\\organ.png",
      parentPath: "C:\\Materials\\Biology\\Diagrams",
      parentFolderName: "Diagrams"
    };
    const chemistryImage = {
      ...commonImage,
      id: "C:\\Materials\\Chemistry\\cell-model.jpg",
      fileName: "cell-model.jpg",
      filePath: "C:\\Materials\\Chemistry\\cell-model.jpg",
      parentPath: "C:\\Materials\\Chemistry",
      parentFolderName: "Chemistry"
    };
    const invoke = createBrowseInvoke({
      imageFolders: [sampleSqliteFolder("image", "C:\\Materials")],
      imageAssets: [biologyImage, biologyDiagram, chemistryImage]
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);

    expect(await screen.findByRole("button", { name: "画像候補: cell-model.jpg" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "フォルダ: Biology" }));

    expect(screen.getByText("選択中: Biology")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "画像候補: cell.jpg" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "画像候補: organ-cell.png" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "画像候補: cell-model.jpg" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox", { name: "候補検索" }), { target: { value: "cell Biology" } });

    expect(screen.getByRole("button", { name: "画像候補: cell.jpg" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "画像候補: organ-cell.png" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "画像候補: cell-model.jpg" })).not.toBeInTheDocument();
  });

  it("moves folder selection with previous and next controls", async () => {
    const biologyImage = {
      ...sampleImage,
      id: "C:\\Materials\\Biology\\cell.jpg",
      fileName: "cell.jpg",
      filePath: "C:\\Materials\\Biology\\cell.jpg",
      parentPath: "C:\\Materials\\Biology",
      parentFolderName: "Biology"
    };
    const chemistryImage = {
      ...commonImage,
      id: "C:\\Materials\\Chemistry\\cell-model.jpg",
      fileName: "cell-model.jpg",
      filePath: "C:\\Materials\\Chemistry\\cell-model.jpg",
      parentPath: "C:\\Materials\\Chemistry",
      parentFolderName: "Chemistry"
    };
    const diagramImage = {
      ...sampleImage,
      id: "C:\\Materials\\Biology\\Diagrams\\organ.png",
      fileName: "organ-cell.png",
      filePath: "C:\\Materials\\Biology\\Diagrams\\organ.png",
      parentPath: "C:\\Materials\\Biology\\Diagrams",
      parentFolderName: "Diagrams"
    };
    const invoke = createBrowseInvoke({
      imageFolders: [sampleSqliteFolder("image", "C:\\Materials")],
      imageAssets: [chemistryImage, diagramImage, biologyImage]
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    expect(await screen.findByRole("button", { name: "画像候補: cell-model.jpg" })).toBeInTheDocument();

    const previousFolderButton = screen.getByRole("button", { name: "前のフォルダ" });
    const nextFolderButton = screen.getByRole("button", { name: "次のフォルダ" });
    expect(previousFolderButton).toBeDisabled();

    fireEvent.click(nextFolderButton);
    expect(screen.getByText("選択中: Biology")).toBeInTheDocument();
    expect(previousFolderButton).not.toBeDisabled();
    expect(screen.getByRole("button", { name: "画像候補: cell.jpg" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "画像候補: cell-model.jpg" })).not.toBeInTheDocument();

    fireEvent.click(nextFolderButton);
    expect(screen.getByText("選択中: Chemistry")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "画像候補: cell-model.jpg" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "画像候補: cell.jpg" })).not.toBeInTheDocument();

    fireEvent.click(previousFolderButton);
    expect(screen.getByText("選択中: Biology")).toBeInTheDocument();
  });

  it("moves image folders with ArrowRight and ArrowLeft while the search input is focused", async () => {
    const biologyImage = {
      ...sampleImage,
      id: "C:\\Materials\\Biology\\cell.jpg",
      fileName: "cell.jpg",
      filePath: "C:\\Materials\\Biology\\cell.jpg",
      parentPath: "C:\\Materials\\Biology",
      parentFolderName: "Biology"
    };
    const chemistryImage = {
      ...commonImage,
      id: "C:\\Materials\\Chemistry\\cell-model.jpg",
      fileName: "cell-model.jpg",
      filePath: "C:\\Materials\\Chemistry\\cell-model.jpg",
      parentPath: "C:\\Materials\\Chemistry",
      parentFolderName: "Chemistry"
    };
    const invoke = createBrowseInvoke({
      imageFolders: [sampleSqliteFolder("image", "C:\\Materials")],
      imageAssets: [chemistryImage, biologyImage]
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    const searchInput = screen.getByRole("textbox", { name: "候補検索" });
    searchInput.focus();
    expect(await screen.findByRole("button", { name: "画像候補: cell-model.jpg" })).toBeInTheDocument();

    fireEvent.keyDown(searchInput, { key: "ArrowRight" });

    expect(screen.getByText("選択中: Biology")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "画像候補: cell.jpg" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "画像候補: cell-model.jpg" })).not.toBeInTheDocument();

    fireEvent.keyDown(searchInput, { key: "ArrowLeft" });

    expect(screen.getByText("選択中: すべてのフォルダ")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "画像候補: cell-model.jpg" })).toBeInTheDocument();
  });

  it("moves document folders with ArrowRight and ArrowLeft", async () => {
    const biologyDocument = {
      ...sampleDocument,
      id: "C:\\Materials\\Biology\\photosynthesis.pdf",
      fileName: "photosynthesis.pdf",
      filePath: "C:\\Materials\\Biology\\photosynthesis.pdf",
      parentPath: "C:\\Materials\\Biology",
      parentFolderName: "Biology"
    };
    const chemistryDocument = {
      ...commonDocument,
      id: "C:\\Materials\\Chemistry\\reaction.pdf",
      fileName: "reaction.pdf",
      filePath: "C:\\Materials\\Chemistry\\reaction.pdf",
      parentPath: "C:\\Materials\\Chemistry",
      parentFolderName: "Chemistry"
    };
    const invoke = createBrowseInvoke({
      documentFolders: [sampleSqliteFolder("document", "C:\\Materials")],
      documentAssets: [chemistryDocument, biologyDocument]
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });

    const searchPanel = screen.getByRole("region", { name: "候補検索" });
    expect(await screen.findByRole("button", { name: "文書候補: reaction.pdf" })).toBeInTheDocument();

    fireEvent.keyDown(searchPanel, { key: "ArrowRight" });

    expect(screen.getByText("選択中: Biology")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "文書候補: photosynthesis.pdf" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "文書候補: reaction.pdf" })).not.toBeInTheDocument();

    fireEvent.keyDown(searchPanel, { key: "ArrowLeft" });

    expect(screen.getByText("選択中: すべてのフォルダ")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "文書候補: reaction.pdf" })).toBeInTheDocument();
  });

  it("switches search targets with Alt+ArrowDown and Alt+ArrowUp without breaking candidates", async () => {
    const biologyImage = {
      ...sampleImage,
      id: "C:\\Materials\\Biology\\cell.jpg",
      fileName: "cell.jpg",
      filePath: "C:\\Materials\\Biology\\cell.jpg",
      parentPath: "C:\\Materials\\Biology",
      parentFolderName: "Biology"
    };
    const biologyDocument = {
      ...sampleDocument,
      id: "C:\\Materials\\Biology\\photosynthesis.pdf",
      fileName: "photosynthesis.pdf",
      filePath: "C:\\Materials\\Biology\\photosynthesis.pdf",
      parentPath: "C:\\Materials\\Biology",
      parentFolderName: "Biology"
    };
    const invoke = createBrowseInvoke({
      imageFolders: [sampleSqliteFolder("image", "C:\\Materials\\Biology")],
      documentFolders: [sampleSqliteFolder("document", "C:\\Materials\\Biology")],
      imageAssets: [biologyImage],
      documentAssets: [biologyDocument]
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    const searchPanel = screen.getByRole("region", { name: "候補検索" });
    expect(await screen.findByRole("button", { name: "画像候補: cell.jpg" })).toBeInTheDocument();

    fireEvent.keyDown(searchPanel, { key: "ArrowDown", altKey: true });

    expect(screen.getByRole("combobox", { name: "検索対象" })).toHaveValue("documents");
    expect(await screen.findByRole("button", { name: "文書候補: photosynthesis.pdf" })).toBeInTheDocument();

    fireEvent.keyDown(searchPanel, { key: "ArrowDown", altKey: true });

    expect(screen.getByRole("combobox", { name: "検索対象" })).toHaveValue("parts");

    fireEvent.keyDown(searchPanel, { key: "ArrowDown", altKey: true });

    expect(screen.getByRole("combobox", { name: "検索対象" })).toHaveValue("images");
    expect(await screen.findByRole("button", { name: "画像候補: cell.jpg" })).toBeInTheDocument();

    fireEvent.keyDown(searchPanel, { key: "ArrowUp", altKey: true });

    expect(screen.getByRole("combobox", { name: "検索対象" })).toHaveValue("parts");
  });

  it("does not use ArrowLeft or ArrowRight for folder switching in parts or textarea editing", async () => {
    const biologyImage = {
      ...sampleImage,
      id: "C:\\Materials\\Biology\\cell.jpg",
      fileName: "cell.jpg",
      filePath: "C:\\Materials\\Biology\\cell.jpg",
      parentPath: "C:\\Materials\\Biology",
      parentFolderName: "Biology"
    };
    const chemistryImage = {
      ...commonImage,
      id: "C:\\Materials\\Chemistry\\cell-model.jpg",
      fileName: "cell-model.jpg",
      filePath: "C:\\Materials\\Chemistry\\cell-model.jpg",
      parentPath: "C:\\Materials\\Chemistry",
      parentFolderName: "Chemistry"
    };
    const invoke = createBrowseInvoke({
      imageFolders: [sampleSqliteFolder("image", "C:\\Materials")],
      imageAssets: [biologyImage, chemistryImage]
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    const searchPanel = screen.getByRole("region", { name: "候補検索" });
    await screen.findByRole("button", { name: "画像候補: cell-model.jpg" });
    fireEvent.keyDown(searchPanel, { key: "ArrowRight" });
    expect(screen.getByText("選択中: Biology")).toBeInTheDocument();

    fireEvent.keyDown(searchPanel, { key: "ArrowDown", altKey: true });
    fireEvent.keyDown(searchPanel, { key: "ArrowDown", altKey: true });
    expect(screen.getByRole("combobox", { name: "検索対象" })).toHaveValue("parts");

    fireEvent.keyDown(searchPanel, { key: "ArrowRight" });
    fireEvent.click(screen.getByRole("button", { name: "パーツ追加" }));
    const partBody = screen.getByRole("textbox", { name: "本文" });
    partBody.focus();
    fireEvent.keyDown(partBody, { key: "ArrowRight" });

    fireEvent.keyDown(searchPanel, { key: "ArrowUp", altKey: true });
    fireEvent.keyDown(searchPanel, { key: "ArrowUp", altKey: true });

    expect(screen.getByRole("combobox", { name: "検索対象" })).toHaveValue("images");
    expect(screen.getByText("選択中: Biology")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "画像候補: cell-model.jpg" })).not.toBeInTheDocument();
  });

  it("highlights image result terms split across file name and folder name", async () => {
    const biologyImage = {
      ...sampleImage,
      id: "C:\\Materials\\Biology\\cell.jpg",
      fileName: "cell.jpg",
      filePath: "C:\\Materials\\Biology\\cell.jpg",
      parentPath: "C:\\Materials\\Biology",
      parentFolderName: "Biology"
    };
    const invoke = createBrowseInvoke({
      imageFolders: [sampleSqliteFolder("image", "C:\\Materials\\Biology")],
      imageAssets: [biologyImage]
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    fireEvent.change(screen.getByRole("textbox", { name: "候補検索" }), { target: { value: "cell Biology" } });

    const result = await screen.findByRole("button", { name: "画像候補: cell.jpg" });
    const highlightedTerms = Array.from(result.querySelectorAll("mark.queryHighlight")).map(
      (element) => element.textContent
    );
    expect(highlightedTerms).toEqual(["cell", "Biology"]);
  });

  it("keeps image and document folder selections independent when switching search targets", async () => {
    const biologyImage = {
      ...sampleImage,
      id: "C:\\Materials\\Biology\\cell.jpg",
      fileName: "cell.jpg",
      filePath: "C:\\Materials\\Biology\\cell.jpg",
      parentPath: "C:\\Materials\\Biology",
      parentFolderName: "Biology"
    };
    const chemistryDocument = {
      ...commonDocument,
      id: "C:\\Materials\\Chemistry\\reaction.pdf",
      fileName: "reaction.pdf",
      filePath: "C:\\Materials\\Chemistry\\reaction.pdf",
      parentPath: "C:\\Materials\\Chemistry",
      parentFolderName: "Chemistry"
    };
    const invoke = createBrowseInvoke({
      imageFolders: [sampleSqliteFolder("image", "C:\\Materials\\Biology")],
      documentFolders: [sampleSqliteFolder("document", "C:\\Materials\\Chemistry")],
      imageAssets: [biologyImage],
      documentAssets: [chemistryDocument]
    });
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "フォルダ: Biology" }));
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });

    expect(await screen.findByRole("button", { name: "文書候補: reaction.pdf" })).toBeInTheDocument();
    expect(screen.getByText("選択中: すべてのフォルダ")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "images" } });

    expect(await screen.findByText("選択中: Biology")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "画像候補: cell.jpg" })).toBeInTheDocument();
  });

  it("replaces selected material set folder links through SQLite when a material folder is chosen", async () => {
    const biologyFolder = {
      id: "image:C:\\BioDocs",
      kind: "image",
      path: "C:\\BioDocs",
      addedAt: "2026-06-12T00:00:00.000Z",
      updatedAt: "2026-06-12T00:00:00.000Z"
    };
    const biologyDocumentFolder = {
      ...biologyFolder,
      id: "document:C:\\BioDocs",
      kind: "document"
    };
    const chemistryFolder = {
      id: "image:C:\\Chemistry",
      kind: "image",
      path: "C:\\Chemistry",
      addedAt: "2026-06-15T00:00:00.000Z",
      updatedAt: "2026-06-15T00:00:00.000Z"
    };
    const chemistryDocumentFolder = {
      ...chemistryFolder,
      id: "document:C:\\Chemistry",
      kind: "document"
    };
    const chemistryImage = {
      ...commonImage,
      id: "C:\\Chemistry\\molecule.jpg",
      fileName: "molecule.jpg",
      filePath: "C:\\Chemistry\\molecule.jpg",
      parentPath: "C:\\Chemistry",
      parentFolderName: "Chemistry"
    };
    const chemistryDocument = {
      ...commonDocument,
      id: "C:\\Chemistry\\stoichiometry.pdf",
      fileName: "stoichiometry.pdf",
      filePath: "C:\\Chemistry\\stoichiometry.pdf",
      parentPath: "C:\\Chemistry",
      parentFolderName: "Chemistry"
    };
    let imageFolders = [biologyFolder];
    let documentFolders = [biologyDocumentFolder];
    let materialSetFolders = [biologyFolder, biologyDocumentFolder];
    let imageAssets = [sampleImage];
    let documentAssets = [sampleDocument];
    const invoke = vi.fn(
      (
        command: string,
        args?: {
          key?: string;
          kind?: string;
          materialSetId?: string;
          folderId?: string;
          folderIds?: string[];
          folderPath?: string;
          path?: string;
        }
      ) => {
        if (command === "sqlite_get_app_meta") {
          return Promise.resolve("2026-06-14T00:00:00.000Z");
        }

        if (command === "sqlite_get_setting") {
          return Promise.resolve(args?.key === "sebastian.materialSets.lastSelectedId" ? "set-bio" : null);
        }

        if (command === "sqlite_list_material_sets") {
          return Promise.resolve([bioMaterialSet]);
        }

        if (command === "sqlite_list_material_set_folders") {
          return Promise.resolve(args?.materialSetId === "set-bio" ? materialSetFolders : []);
        }

        if (command === "sqlite_list_material_set_part_ids") {
          return Promise.resolve(["part-1"]);
        }

        if (command === "sqlite_list_asset_folders" && args?.kind === "image") {
          return Promise.resolve(imageFolders);
        }

        if (command === "sqlite_list_asset_folders" && args?.kind === "document") {
          return Promise.resolve(documentFolders);
        }

        if (command === "sqlite_list_assets" && args?.kind === "image") {
          return Promise.resolve(imageAssets);
        }

        if (command === "sqlite_list_assets" && args?.kind === "document") {
          return Promise.resolve(documentAssets);
        }

        if (command === "sqlite_list_document_texts" || command === "sqlite_refresh_document_texts_for_folders") {
          return Promise.resolve([]);
        }

        if (command === "sqlite_list_parts") {
          return Promise.resolve([]);
        }

        if (command === "select_image_folder") {
          return Promise.resolve("C:\\Chemistry");
        }

        if (command === "scan_image_folder") {
          return Promise.resolve(args?.folderPath === "C:\\Chemistry" ? [chemistryImage] : []);
        }

        if (command === "scan_document_folder") {
          return Promise.resolve(args?.folderPath === "C:\\Chemistry" ? [chemistryDocument] : []);
        }

        if (command === "sqlite_upsert_asset_folder") {
          if (args?.kind === "image") {
            imageFolders = [biologyFolder, chemistryFolder];
          }
          if (args?.kind === "document") {
            documentFolders = [biologyDocumentFolder, chemistryDocumentFolder];
          }
          return Promise.resolve(undefined);
        }

        if (command === "sqlite_replace_assets") {
          if (args?.kind === "image") {
            imageAssets = [sampleImage, chemistryImage];
          }
          if (args?.kind === "document") {
            documentAssets = [sampleDocument, chemistryDocument];
          }
          return Promise.resolve(undefined);
        }

        if (command === "sqlite_replace_material_set_folders") {
          materialSetFolders = [chemistryFolder, chemistryDocumentFolder];
          return Promise.resolve(undefined);
        }

        return Promise.resolve(undefined);
      }
    );
    const { default: App } = await importSqliteApp(invoke);

    render(<App />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "教材セット" })).toHaveValue("set-bio"));

    fireEvent.click(screen.getByRole("button", { name: "教材フォルダ" }));

    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("sqlite_replace_material_set_folders", {
        materialSetId: "set-bio",
        folderIds: ["image:C:\\Chemistry", "document:C:\\Chemistry"]
      })
    );
    expect(await screen.findByRole("button", { name: "画像候補: molecule.jpg" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "画像候補: photo-a.jpg" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });
    expect(await screen.findByRole("button", { name: "文書候補: stoichiometry.pdf" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "文書候補: photosynthesis.pdf" })).not.toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalledWith("sqlite_add_material_set_part", expect.anything());
  });
});
