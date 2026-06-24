import type { ImageAsset } from "../../types/image";
import { sortAssets, type AssetSortMode } from "../files/assetSort";
import { getQueryTerms, matchesAllQueryTerms, normalizeQueryText } from "../search/queryTerms";

const IMAGE_RESULT_LIMIT = 20;

const normalizeExtension = (value: string): string => {
  const normalizedValue = normalizeQueryText(value);
  return normalizedValue.startsWith(".") ? normalizedValue.slice(1) : normalizedValue;
};

export const matchesImageQuery = (image: ImageAsset, query: string): boolean => {
  if (getQueryTerms(query).length === 0) {
    return true;
  }

  const normalizedExtension = normalizeExtension(image.extension);
  const searchableText = [
    image.fileName,
    image.parentFolderName,
    image.parentPath,
    image.extension,
    normalizedExtension,
    normalizedExtension ? `.${normalizedExtension}` : ""
  ].join(" ");

  return matchesAllQueryTerms(searchableText, query);
};

export const getImageSearchResults = (
  images: ImageAsset[],
  query: string,
  sortMode?: AssetSortMode
): ImageAsset[] => sortAssets(images.filter((image) => matchesImageQuery(image, query)), sortMode).slice(0, IMAGE_RESULT_LIMIT);
