import { describe, expect, it } from "vitest";
import type { DocumentAsset } from "./documentTypes";
import { getAdjacentDocumentPath } from "./documentInteraction";

const sampleDocument = (overrides: Partial<DocumentAsset> = {}): DocumentAsset => ({
  id: "C:\\Docs\\lesson.pdf",
  fileName: "lesson.pdf",
  filePath: "C:\\Docs\\lesson.pdf",
  parentPath: "C:\\Docs",
  parentFolderName: "Docs",
  extension: ".pdf",
  modifiedAt: "2026-06-12T00:00:00.000Z",
  kind: "document",
  ...overrides
});

describe("documentInteraction", () => {
  it("moves to the next document path", () => {
    const documents = [
      sampleDocument({ filePath: "a" }),
      sampleDocument({ filePath: "b" }),
      sampleDocument({ filePath: "c" })
    ];

    expect(getAdjacentDocumentPath(documents, "b", "next")).toBe("c");
  });

  it("moves to the previous document path", () => {
    const documents = [
      sampleDocument({ filePath: "a" }),
      sampleDocument({ filePath: "b" }),
      sampleDocument({ filePath: "c" })
    ];

    expect(getAdjacentDocumentPath(documents, "b", "previous")).toBe("a");
  });

  it("keeps the current edge document selected", () => {
    const documents = [sampleDocument({ filePath: "a" }), sampleDocument({ filePath: "b" })];

    expect(getAdjacentDocumentPath(documents, "a", "previous")).toBe("a");
    expect(getAdjacentDocumentPath(documents, "b", "next")).toBe("b");
  });

  it("selects the first document when there is no current selection", () => {
    const documents = [sampleDocument({ filePath: "a" }), sampleDocument({ filePath: "b" })];

    expect(getAdjacentDocumentPath(documents, null, "next")).toBe("a");
  });

  it("returns null when there are no document results", () => {
    expect(getAdjacentDocumentPath([], null, "next")).toBeNull();
  });
});
