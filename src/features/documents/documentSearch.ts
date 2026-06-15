import type { DocumentText } from "../storage/sqliteDatabase";
import type { DocumentAsset } from "./documentTypes";
import { normalizeDocumentExtension } from "./documentTypes";

const DOCUMENT_RESULT_LIMIT = 20;
const BODY_SNIPPET_CONTEXT_LENGTH = 18;

export type DocumentSearchResult = DocumentAsset & {
  textSnippet?: string;
};

const normalize = (value: string): string => value.trim().toLocaleLowerCase("ja-JP");

const normalizePathForLookup = (value: string): string => value.replace(/\//g, "\\").toLocaleLowerCase("ja-JP");

const normalizeBodyText = (value: string): string => value.replace(/\s+/g, " ").trim();

const updatedAtSearchText = (modifiedAt: string): string => {
  const date = new Date(modifiedAt);

  if (Number.isNaN(date.getTime())) {
    return modifiedAt;
  }

  return [modifiedAt, modifiedAt.slice(0, 10), date.toLocaleDateString("ja-JP")].join(" ");
};

const isDocxDocument = (document: DocumentAsset): boolean => normalizeDocumentExtension(document.extension) === ".docx";

const isSearchableDocumentText = (document: DocumentAsset, documentText: DocumentText | undefined): documentText is DocumentText =>
  isDocxDocument(document) &&
  documentText?.status === "ready" &&
  documentText.extractedText.trim().length > 0;

const createDocumentTextLookup = (documentTexts: DocumentText[]): Map<string, DocumentText> => {
  const lookup = new Map<string, DocumentText>();

  for (const documentText of documentTexts) {
    lookup.set(normalizePathForLookup(documentText.filePath), documentText);
  }

  return lookup;
};

const getDocumentTextForAsset = (
  lookup: ReadonlyMap<string, DocumentText>,
  document: DocumentAsset
): DocumentText | undefined => lookup.get(normalizePathForLookup(document.filePath));

const matchesDocumentBody = (document: DocumentAsset, query: string, documentText?: DocumentText): boolean => {
  const normalizedQuery = normalize(query);

  if (!normalizedQuery || !isSearchableDocumentText(document, documentText)) {
    return false;
  }

  return normalize(documentText.extractedText).includes(normalizedQuery);
};

const createBodySnippet = (document: DocumentAsset, query: string, documentText?: DocumentText): string | undefined => {
  const normalizedQuery = normalize(query);

  if (!normalizedQuery || !isSearchableDocumentText(document, documentText)) {
    return undefined;
  }

  const displayText = normalizeBodyText(documentText.extractedText);
  const hitIndex = normalize(displayText).indexOf(normalizedQuery);

  if (hitIndex < 0) {
    return undefined;
  }

  const start = Math.max(hitIndex - BODY_SNIPPET_CONTEXT_LENGTH, 0);
  const end = Math.min(hitIndex + query.trim().length + BODY_SNIPPET_CONTEXT_LENGTH, displayText.length);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < displayText.length ? "…" : "";

  return `${prefix}${displayText.slice(start, end)}${suffix}`;
};

export const matchesDocumentQuery = (
  document: DocumentAsset,
  query: string,
  documentText?: DocumentText
): boolean => {
  const normalizedQuery = normalize(query);

  if (!normalizedQuery) {
    return true;
  }

  const normalizedExtensionQuery = normalizeDocumentExtension(normalizedQuery);
  const searchableText = [
    document.fileName,
    document.parentFolderName,
    document.parentPath,
    document.extension,
    updatedAtSearchText(document.modifiedAt)
  ].join(" ");

  return (
    normalize(searchableText).includes(normalizedQuery) ||
    normalizeDocumentExtension(document.extension).includes(normalizedExtensionQuery) ||
    matchesDocumentBody(document, query, documentText)
  );
};

export const getDocumentSearchResults = (
  documents: DocumentAsset[],
  query: string,
  documentTexts: DocumentText[] = []
): DocumentSearchResult[] => {
  const documentTextLookup = createDocumentTextLookup(documentTexts);

  return documents
    .filter((document) => matchesDocumentQuery(document, query, getDocumentTextForAsset(documentTextLookup, document)))
    .map((document) => {
      const textSnippet = createBodySnippet(document, query, getDocumentTextForAsset(documentTextLookup, document));

      return textSnippet ? { ...document, textSnippet } : document;
    })
    .sort((left, right) => {
      const modifiedAtComparison = right.modifiedAt.localeCompare(left.modifiedAt);

      if (modifiedAtComparison !== 0) {
        return modifiedAtComparison;
      }

      return left.fileName.localeCompare(right.fileName, "ja-JP");
    })
    .slice(0, DOCUMENT_RESULT_LIMIT);
};
