import { describe, expect, it } from "vitest";
import type { DocumentAsset } from "./documentTypes";
import { getDocumentSearchResults, matchesDocumentQuery } from "./documentSearch";

const sampleDocument = (overrides: Partial<DocumentAsset> = {}): DocumentAsset => ({
  id: "C:\\Materials\\Biology\\photosynthesis.pdf",
  fileName: "photosynthesis.pdf",
  filePath: "C:\\Materials\\Biology\\photosynthesis.pdf",
  parentPath: "C:\\Materials\\Biology",
  parentFolderName: "Biology",
  extension: ".pdf",
  modifiedAt: "2026-06-12T00:00:00.000Z",
  kind: "document",
  ...overrides
});

describe("documentSearch", () => {
  it("matches a file name case-insensitively", () => {
    expect(matchesDocumentQuery(sampleDocument(), "PHOTO")).toBe(true);
  });

  it("matches a parent folder name and parent path", () => {
    expect(matchesDocumentQuery(sampleDocument(), "biology")).toBe(true);
    expect(matchesDocumentQuery(sampleDocument(), "materials")).toBe(true);
  });

  it("matches an extension with or without the leading dot", () => {
    expect(matchesDocumentQuery(sampleDocument(), "pdf")).toBe(true);
    expect(matchesDocumentQuery(sampleDocument(), ".pdf")).toBe(true);
  });

  it("matches an ISO update date", () => {
    expect(matchesDocumentQuery(sampleDocument(), "2026-06-12")).toBe(true);
  });

  it("matches every document when the query is empty", () => {
    expect(matchesDocumentQuery(sampleDocument(), "   ")).toBe(true);
  });

  it("does not match an unrelated query", () => {
    expect(matchesDocumentQuery(sampleDocument(), "edo")).toBe(false);
  });

  it("returns up to twenty matching documents sorted by modifiedAt descending", () => {
    const documents = Array.from({ length: 22 }, (_, index) =>
      sampleDocument({
        id: `document-${index}`,
        fileName: `lesson-${index}.docx`,
        filePath: `C:\\Materials\\Lessons\\lesson-${index}.docx`,
        extension: ".docx",
        modifiedAt: `2026-06-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`
      })
    );

    expect(getDocumentSearchResults(documents, "lesson")).toHaveLength(20);
    expect(getDocumentSearchResults(documents, "lesson").map((document) => document.id).slice(0, 3)).toEqual([
      "document-21",
      "document-20",
      "document-19"
    ]);
  });
});
