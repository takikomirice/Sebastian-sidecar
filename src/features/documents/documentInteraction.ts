import type { DocumentAsset } from "./documentTypes";

export const getAdjacentDocumentPath = (
  documents: DocumentAsset[],
  currentPath: string | null,
  direction: "next" | "previous"
): string | null => {
  if (documents.length === 0) {
    return null;
  }

  if (!currentPath) {
    return documents[0].filePath;
  }

  const currentIndex = documents.findIndex((document) => document.filePath === currentPath);

  if (currentIndex < 0) {
    return documents[0].filePath;
  }

  const offset = direction === "next" ? 1 : -1;
  const nextIndex = Math.min(Math.max(currentIndex + offset, 0), documents.length - 1);
  return documents[nextIndex].filePath;
};
