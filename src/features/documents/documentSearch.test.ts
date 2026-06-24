import { describe, expect, it } from "vitest";
import type { DocumentText } from "../storage/sqliteDatabase";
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

const sampleDocumentText = (overrides: Partial<DocumentText> = {}): DocumentText => ({
  assetId: "C:\\Materials\\Biology\\cell-respiration.docx",
  filePath: "C:\\Materials\\Biology\\cell-respiration.docx",
  extractedText: "細胞呼吸では、グルコースが分解され、ATPが合成されます。",
  extractedAt: "2026-06-14T01:00:00.000Z",
  sourceModifiedAt: "2026-06-12T00:00:00.000Z",
  sourceSize: 256,
  status: "ready",
  errorMessage: null,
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

  it("matches a docx by extracted body text", () => {
    const document = sampleDocument({
      id: "C:\\Materials\\Biology\\cell-respiration.docx",
      fileName: "cell-respiration.docx",
      filePath: "C:\\Materials\\Biology\\cell-respiration.docx",
      extension: ".docx"
    });

    expect(getDocumentSearchResults([document], "グルコース", [sampleDocumentText()])).toMatchObject([
      { fileName: "cell-respiration.docx" }
    ]);
  });

  it("matches a term that appears only in docx body text", () => {
    const document = sampleDocument({
      id: "C:\\Materials\\Biology\\lesson.docx",
      fileName: "lesson.docx",
      filePath: "C:\\Materials\\Biology\\lesson.docx",
      extension: ".docx"
    });

    expect(
      getDocumentSearchResults(
        [document],
        "グルコース",
        [sampleDocumentText({ filePath: "C:\\Materials\\Biology\\lesson.docx" })]
      )
    ).toHaveLength(1);
  });

  it("does not use stored PDF text as a body search target", () => {
    const document = sampleDocument({
      id: "C:\\Materials\\Biology\\lesson.pdf",
      fileName: "lesson.pdf",
      filePath: "C:\\Materials\\Biology\\lesson.pdf",
      extension: ".pdf"
    });

    expect(
      getDocumentSearchResults(
        [document],
        "グルコース",
        [sampleDocumentText({ filePath: "C:\\Materials\\Biology\\lesson.pdf" })]
      )
    ).toEqual([]);
  });

  it("ignores failed docx extraction records without failing the search", () => {
    const document = sampleDocument({
      id: "C:\\Materials\\Biology\\broken.docx",
      fileName: "broken.docx",
      filePath: "C:\\Materials\\Biology\\broken.docx",
      extension: ".docx"
    });

    expect(
      getDocumentSearchResults(
        [document],
        "グルコース",
        [
          sampleDocumentText({
            filePath: "C:\\Materials\\Biology\\broken.docx",
            extractedText: "",
            status: "failed",
            errorMessage: "broken docx"
          })
        ]
      )
    ).toEqual([]);
  });

  it("adds a short body snippet when a docx body matches", () => {
    const document = sampleDocument({
      id: "C:\\Materials\\Biology\\cell-respiration.docx",
      fileName: "cell-respiration.docx",
      filePath: "C:\\Materials\\Biology\\cell-respiration.docx",
      extension: ".docx"
    });

    expect(getDocumentSearchResults([document], "グルコース", [sampleDocumentText()])[0]).toMatchObject({
      textSnippet: "細胞呼吸では、グルコースが分解され、ATPが合成されます。"
    });
  });

  it("matches all query terms across file name, folder, and docx body text", () => {
    const document = sampleDocument({
      id: "C:\\Materials\\Biology\\cell-respiration.docx",
      fileName: "cell-respiration.docx",
      filePath: "C:\\Materials\\Biology\\cell-respiration.docx",
      extension: ".docx"
    });

    expect(getDocumentSearchResults([document], "cell biology グルコース", [sampleDocumentText()])).toMatchObject([
      { fileName: "cell-respiration.docx" }
    ]);
  });

  it("splits document queries by full-width spaces", () => {
    const document = sampleDocument({
      id: "C:\\Materials\\Biology\\cell-respiration.docx",
      fileName: "cell-respiration.docx",
      filePath: "C:\\Materials\\Biology\\cell-respiration.docx",
      extension: ".docx"
    });

    expect(getDocumentSearchResults([document], "cell　グルコース", [sampleDocumentText()])).toHaveLength(1);
  });

  it("adds a body snippet around the first body term in a multi-word search", () => {
    const document = sampleDocument({
      id: "C:\\Materials\\Biology\\cell-respiration.docx",
      fileName: "cell-respiration.docx",
      filePath: "C:\\Materials\\Biology\\cell-respiration.docx",
      extension: ".docx"
    });

    expect(getDocumentSearchResults([document], "cell ATP", [sampleDocumentText()])[0]).toMatchObject({
      textSnippet: "細胞呼吸では、グルコースが分解され、ATPが合成されます。"
    });
  });

  it("keeps extension and update-date matching inside multi-word document searches", () => {
    expect(getDocumentSearchResults([sampleDocument()], "biology pdf 2026-06-12")).toMatchObject([
      { fileName: "photosynthesis.pdf" }
    ]);
    expect(getDocumentSearchResults([sampleDocument()], "biology .pdf 2026/6/12")).toMatchObject([
      { fileName: "photosynthesis.pdf" }
    ]);
  });

  it("returns up to twenty matching documents sorted by natural name order by default", () => {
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
      "document-0",
      "document-1",
      "document-2"
    ]);
  });

  it("uses the requested document sort mode", () => {
    const documents = Array.from({ length: 22 }, (_, index) =>
      sampleDocument({
        id: `document-${index}`,
        fileName: `lesson-${index}.docx`,
        filePath: `C:\\Materials\\Lessons\\lesson-${index}.docx`,
        extension: ".docx",
        modifiedAt: `2026-06-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`
      })
    );

    expect(getDocumentSearchResults(documents, "lesson", [], "modifiedDesc").map((document) => document.id).slice(0, 3)).toEqual([
      "document-21",
      "document-20",
      "document-19"
    ]);
  });
});
