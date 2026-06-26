import type { Part } from "../../types/part";
import { getQueryTerms, matchesAllQueryTerms } from "../search/queryTerms";

const NORMAL_RESULT_LIMIT = 20;
const SEARCH_RESULT_LIMIT = 20;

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
  if (getQueryTerms(query).length === 0) {
    return true;
  }

  const kindText = part.kind === "docx" ? "docx Wordパーツ Word" : "text";
  const searchableText = [part.title, part.body, kindText].join(" ");
  return matchesAllQueryTerms(searchableText, query);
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
  if (getQueryTerms(query).length === 0) {
    return sortPartsForSuggestions(parts).slice(0, NORMAL_RESULT_LIMIT);
  }

  return sortPartsForSearch(parts.filter((part) => matchesPartQuery(part, query))).slice(0, SEARCH_RESULT_LIMIT);
};

export const markPartUsed = (part: Part, now = new Date()): Part => ({
  ...part,
  lastUsedAt: now.toISOString(),
  useCount: (part.useCount ?? 0) + 1
});
