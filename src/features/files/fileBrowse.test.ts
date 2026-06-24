import { describe, expect, it } from "vitest";
import type { DocumentAsset } from "../documents/documentTypes";
import { createAssetBrowseFolders, filterAssetsByBrowseFolder, getPagedBrowseAssets } from "./fileBrowse";

const sampleDocument = (overrides: Partial<DocumentAsset> = {}): DocumentAsset => ({
  id: "C:\\Materials\\Biology\\cells.pdf",
  fileName: "cells.pdf",
  filePath: "C:\\Materials\\Biology\\cells.pdf",
  parentPath: "C:\\Materials\\Biology",
  parentFolderName: "Biology",
  extension: ".pdf",
  modifiedAt: "2026-06-12T00:00:00.000Z",
  kind: "document",
  ...overrides
});

describe("fileBrowse", () => {
  it("creates compact folder choices from indexed asset metadata", () => {
    const folders = createAssetBrowseFolders([
      sampleDocument({ id: "bio-1", fileName: "cells.pdf", filePath: "C:\\Materials\\Biology\\cells.pdf" }),
      sampleDocument({ id: "bio-2", fileName: "plants.pdf", filePath: "C:\\Materials\\Biology\\plants.pdf" }),
      sampleDocument({
        id: "chem-1",
        fileName: "molecules.pdf",
        filePath: "C:\\Materials\\Chemistry\\molecules.pdf",
        parentPath: "C:\\Materials\\Chemistry",
        parentFolderName: "Chemistry"
      })
    ]);

    expect(folders).toEqual([
      { path: "C:\\Materials\\Biology", name: "Biology", fileCount: 2 },
      { path: "C:\\Materials\\Chemistry", name: "Chemistry", fileCount: 1 }
    ]);
  });

  it("filters files to the selected folder and its descendants", () => {
    const documents = [
      sampleDocument({ id: "root", filePath: "C:\\Materials\\Biology\\cells.pdf" }),
      sampleDocument({
        id: "child",
        filePath: "C:\\Materials\\Biology\\Figures\\cell-chart.pdf",
        parentPath: "C:\\Materials\\Biology\\Figures",
        parentFolderName: "Figures"
      }),
      sampleDocument({
        id: "other",
        filePath: "C:\\Materials\\Chemistry\\molecules.pdf",
        parentPath: "C:\\Materials\\Chemistry",
        parentFolderName: "Chemistry"
      })
    ];

    expect(filterAssetsByBrowseFolder(documents, "C:\\Materials\\Biology").map((document) => document.id)).toEqual([
      "root",
      "child"
    ]);
  });

  it("returns a natural-name sorted browse page without the twenty result cap", () => {
    const documents = Array.from({ length: 25 }, (_, index) =>
      sampleDocument({
        id: `document-${index}`,
        fileName: `lesson-${index}.pdf`,
        filePath: `C:\\Materials\\Biology\\lesson-${index}.pdf`,
        modifiedAt: `2026-06-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`
      })
    );

    const page = getPagedBrowseAssets(documents, 25);

    expect(page).toHaveLength(25);
    expect(page.map((document) => document.id).slice(0, 3)).toEqual(["document-0", "document-1", "document-2"]);
  });

  it("uses the requested browse sort mode", () => {
    const documents = Array.from({ length: 25 }, (_, index) =>
      sampleDocument({
        id: `document-${index}`,
        fileName: `lesson-${index}.pdf`,
        filePath: `C:\\Materials\\Biology\\lesson-${index}.pdf`,
        modifiedAt: `2026-06-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`
      })
    );

    const page = getPagedBrowseAssets(documents, 25, "modifiedDesc");

    expect(page.map((document) => document.id).slice(0, 3)).toEqual(["document-24", "document-23", "document-22"]);
  });
});
