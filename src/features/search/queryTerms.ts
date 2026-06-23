const QUERY_SPLIT_PATTERN = /[\s\u3000]+/u;

export const normalizeQueryText = (value: string): string => value.trim().toLocaleLowerCase("ja-JP");

export const getQueryTerms = (query: string): string[] =>
  normalizeQueryText(query)
    .split(QUERY_SPLIT_PATTERN)
    .filter((term) => term.length > 0);

export const matchesAllQueryTerms = (searchableText: string, query: string): boolean => {
  const terms = getQueryTerms(query);

  if (terms.length === 0) {
    return true;
  }

  const normalizedSearchableText = normalizeQueryText(searchableText);
  return terms.every((term) => normalizedSearchableText.includes(term));
};
