import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

const commonDocument = {
  ...sampleDocument,
  id: "C:\\CommonDocs\\exam.pdf",
  fileName: "exam.pdf",
  filePath: "C:\\CommonDocs\\exam.pdf",
  parentPath: "C:\\CommonDocs",
  parentFolderName: "CommonDocs"
};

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

  return import("./App");
};

describe("App SQLite asset loading", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.doUnmock("@tauri-apps/api/core");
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

      if (command === "scan_document_folder") {
        return Promise.resolve(args?.folderPath === "C:\\BioDocs" ? [sampleDocument] : [commonDocument]);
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
  });
});
