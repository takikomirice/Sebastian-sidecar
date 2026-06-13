import type { Part } from "../../types/part";

const NORMAL_RESULT_LIMIT = 3;
const SEARCH_RESULT_LIMIT = 5;

const normalize = (value: string): string => value.trim().toLocaleLowerCase("ja-JP");

const compareOptionalIsoDesc = (left?: string, right?: string): number => {
  if (left && right) {
    return right.localeCompare(left);
  }

  if (left) {
    return -1;
  }

  if (right) {
    return 1;
  }

  return 0;
};

export const matchesPartQuery = (part: Part, query: string): boolean => {
  const normalizedQuery = normalize(query);

  if (!normalizedQuery) {
    return true;
  }

  const searchableText = [part.title, part.category, part.body, ...part.tags].join(" ");
  return normalize(searchableText).includes(normalizedQuery);
};

export const sortPartsForSuggestions = (parts: Part[]): Part[] =>
  [...parts].sort((left, right) => {
    const lastUsedComparison = compareOptionalIsoDesc(left.lastUsedAt, right.lastUsedAt);

    if (lastUsedComparison !== 0) {
      return lastUsedComparison;
    }

    return right.updatedAt.localeCompare(left.updatedAt);
  });

const sortPartsForSearch = (parts: Part[]): Part[] =>
  [...parts].sort((left, right) => {
    if (Boolean(left.isFavorite) !== Boolean(right.isFavorite)) {
      return left.isFavorite ? -1 : 1;
    }

    const lastUsedComparison = compareOptionalIsoDesc(left.lastUsedAt, right.lastUsedAt);

    if (lastUsedComparison !== 0) {
      return lastUsedComparison;
    }

    return right.updatedAt.localeCompare(left.updatedAt);
  });

export const getPartSearchResults = (parts: Part[], query: string): Part[] => {
  const normalizedQuery = normalize(query);

  if (!normalizedQuery) {
    return sortPartsForSuggestions(parts).slice(0, NORMAL_RESULT_LIMIT);
  }

  return sortPartsForSearch(parts.filter((part) => matchesPartQuery(part, normalizedQuery))).slice(
    0,
    SEARCH_RESULT_LIMIT
  );
};

export const markPartUsed = (part: Part, now = new Date()): Part => ({
  ...part,
  lastUsedAt: now.toISOString(),
  useCount: (part.useCount ?? 0) + 1
});
