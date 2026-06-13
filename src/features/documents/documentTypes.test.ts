import { describe, expect, it } from "vitest";
import { isSupportedDocumentExtension, normalizeDocumentExtension } from "./documentTypes";

describe("documentTypes", () => {
  it("accepts PDF and docx extensions case-insensitively", () => {
    expect(isSupportedDocumentExtension(".pdf")).toBe(true);
    expect(isSupportedDocumentExtension("PDF")).toBe(true);
    expect(isSupportedDocumentExtension(".docx")).toBe(true);
    expect(isSupportedDocumentExtension("DOCX")).toBe(true);
  });

  it("rejects unsupported document extensions", () => {
    expect(isSupportedDocumentExtension(".doc")).toBe(false);
    expect(isSupportedDocumentExtension(".txt")).toBe(false);
    expect(isSupportedDocumentExtension("")).toBe(false);
  });

  it("normalizes supported extensions with a leading dot", () => {
    expect(normalizeDocumentExtension("PDF")).toBe(".pdf");
    expect(normalizeDocumentExtension(".docx")).toBe(".docx");
  });
});
