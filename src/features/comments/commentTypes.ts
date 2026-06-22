export type CommentItem = {
  id: string;
  commentSetId: string;
  title: string;
  body: string;
  category: string;
  tags: string[];
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
};

export type CommentSet = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
};

export type CommentDraft = Pick<CommentItem, "body" | "isFavorite">;

export const DEFAULT_COMMENT_SET_ID = "comment-set-uncategorized";

export const DEFAULT_COMMENT_SET_NAME = "未分類";

export const emptyCommentDraft = (): CommentDraft => ({
  body: "",
  isFavorite: false
});
