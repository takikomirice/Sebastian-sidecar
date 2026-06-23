import type { DocumentText } from "../storage/sqliteDatabase";
import { getQueryTerms, matchesAllQueryTerms, normalizeQueryText } from "../search/queryTerms";
import type { DocumentAsset } from "./documentTypes";
import { normalizeDocumentExtension } from "./documentTypes";

const DOCUMENT_RESULT_LIMIT = 20;
const BODY_SNIPPET_CONTEXT_LENGTH = 18;

export type DocumentSearchResult = DocumentAsset & {
  textSnippet?: string;
};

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

const createBodySnippet = (document: DocumentAsset, query: string, documentText?: DocumentText): string | undefined => {
  const queryTerms = getQueryTerms(query);

  if (queryTerms.length === 0 || !isSearchableDocumentText(document, documentText)) {
    return undefined;
  }

  const displayText = normalizeBodyText(documentText.extractedText);
  const normalizedDisplayText = normalizeQueryText(displayText);
  const bodyHit = queryTerms
    .map((term) => ({ term, hitIndex: normalizedDisplayText.indexOf(term) }))
    .filter((hit) => hit.hitIndex >= 0)
    .sort((left, right) => left.hitIndex - right.hitIndex)[0];

  if (!bodyHit) {
    return undefined;
  }

  const start = Math.max(bodyHit.hitIndex - BODY_SNIPPET_CONTEXT_LENGTH, 0);
  const end = Math.min(bodyHit.hitIndex + bodyHit.term.length + BODY_SNIPPET_CONTEXT_LENGTH, displayText.length);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < displayText.length ? "…" : "";

  return `${prefix}${displayText.slice(start, end)}${suffix}`;
};

export const matchesDocumentQuery = (
  document: DocumentAsset,
  query: string,
  documentText?: DocumentText
): boolean => {
  if (getQueryTerms(query).length === 0) {
    return true;
  }

  const normalizedExtension = normalizeDocumentExtension(document.extension);
  const searchableText = [
    document.fileName,
    document.parentFolderName,
    document.parentPath,
    document.extension,
    normalizedExtension,
    normalizedExtension.startsWith(".") ? normalizedExtension.slice(1) : normalizedExtension,
    updatedAtSearchText(document.modifiedAt),
    isSearchableDocumentText(document, documentText) ? documentText.extractedText : ""
  ].join(" ");

  return matchesAllQueryTerms(searchableText, query);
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
