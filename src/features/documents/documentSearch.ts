import type { DocumentAsset } from "./documentTypes";
import { normalizeDocumentExtension } from "./documentTypes";

const DOCUMENT_RESULT_LIMIT = 20;

const normalize = (value: string): string => value.trim().toLocaleLowerCase("ja-JP");

const updatedAtSearchText = (modifiedAt: string): string => {
  const date = new Date(modifiedAt);

  if (Number.isNaN(date.getTime())) {
    return modifiedAt;
  }

  return [modifiedAt, modifiedAt.slice(0, 10), date.toLocaleDateString("ja-JP")].join(" ");
};

export const matchesDocumentQuery = (document: DocumentAsset, query: string): boolean => {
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
    normalizeDocumentExtension(document.extension).includes(normalizedExtensionQuery)
  );
};

export const getDocumentSearchResults = (documents: DocumentAsset[], query: string): DocumentAsset[] =>
  documents
    .filter((document) => matchesDocumentQuery(document, query))
    .sort((left, right) => {
      const modifiedAtComparison = right.modifiedAt.localeCompare(left.modifiedAt);

      if (modifiedAtComparison !== 0) {
        return modifiedAtComparison;
      }

      return left.fileName.localeCompare(right.fileName, "ja-JP");
    })
    .slice(0, DOCUMENT_RESULT_LIMIT);
