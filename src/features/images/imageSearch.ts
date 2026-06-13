import type { ImageAsset } from "../../types/image";

const IMAGE_RESULT_LIMIT = 20;

const normalize = (value: string): string => value.trim().toLocaleLowerCase("ja-JP");

const normalizeExtension = (value: string): string => {
  const normalizedValue = normalize(value);
  return normalizedValue.startsWith(".") ? normalizedValue.slice(1) : normalizedValue;
};

export const matchesImageQuery = (image: ImageAsset, query: string): boolean => {
  const normalizedQuery = normalize(query);

  if (!normalizedQuery) {
    return true;
  }

  const normalizedExtensionQuery = normalizeExtension(normalizedQuery);
  const searchableText = [image.fileName, image.parentFolderName, image.parentPath].join(" ");

  return (
    normalize(searchableText).includes(normalizedQuery) ||
    normalizeExtension(image.extension).includes(normalizedExtensionQuery)
  );
};

export const getImageSearchResults = (images: ImageAsset[], query: string): ImageAsset[] =>
  images
    .filter((image) => matchesImageQuery(image, query))
    .sort((left, right) => {
      const modifiedAtComparison = right.modifiedAt.localeCompare(left.modifiedAt);

      if (modifiedAtComparison !== 0) {
        return modifiedAtComparison;
      }

      return left.fileName.localeCompare(right.fileName, "ja-JP");
    })
    .slice(0, IMAGE_RESULT_LIMIT);
