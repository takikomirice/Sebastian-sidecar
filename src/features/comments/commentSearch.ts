import type { CommentItem } from "./commentTypes";
import { getQueryTerms, matchesAllQueryTerms } from "../search/queryTerms";

const compareOptionalIsoDesc = (left: string | null, right: string | null): number => {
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

export const matchesCommentQuery = (comment: CommentItem, query: string): boolean => {
  if (getQueryTerms(query).length === 0) {
    return true;
  }

  const searchableText = [comment.title, comment.body, comment.category, ...comment.tags].join(" ");
  return matchesAllQueryTerms(searchableText, query);
};

export const sortCommentsForList = (comments: CommentItem[]): CommentItem[] =>
  [...comments].sort((left, right) => {
    if (left.isFavorite !== right.isFavorite) {
      return left.isFavorite ? -1 : 1;
    }

    const lastUsedComparison = compareOptionalIsoDesc(left.lastUsedAt, right.lastUsedAt);

    if (lastUsedComparison !== 0) {
      return lastUsedComparison;
    }

    return right.updatedAt.localeCompare(left.updatedAt);
  });
