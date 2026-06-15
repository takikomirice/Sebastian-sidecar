export const SUPPORTED_DOCUMENT_EXTENSIONS = [".pdf", ".docx"] as const;

const SUPPORTED_DOCUMENT_EXTENSION_SET: ReadonlySet<string> = new Set(SUPPORTED_DOCUMENT_EXTENSIONS);

export type DocumentAsset = {
  id: string;
  fileName: string;
  filePath: string;
  parentPath: string;
  parentFolderName: string;
  extension: string;
  modifiedAt: string;
  size?: number;
  kind: "document";
};

export type DocumentFolder = {
  id: string;
  path: string;
  addedAt: string;
};

export type DocxImageAsset = {
  id: string;
  fileName: string;
  mediaPath: string;
  previewFilePath: string;
};

export const normalizeDocumentExtension = (value: string): string => {
  const normalizedValue = value.trim().toLocaleLowerCase("ja-JP");

  if (!normalizedValue) {
    return "";
  }

  return normalizedValue.startsWith(".") ? normalizedValue : `.${normalizedValue}`;
};

export const isSupportedDocumentExtension = (value: string): boolean =>
  SUPPORTED_DOCUMENT_EXTENSION_SET.has(normalizeDocumentExtension(value));
