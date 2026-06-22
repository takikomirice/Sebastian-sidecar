import type { SebastianSqliteDatabase } from "../storage/sqliteDatabase";
import { matchesCommentQuery, sortCommentsForList } from "./commentSearch";
import {
  DEFAULT_COMMENT_SET_ID,
  DEFAULT_COMMENT_SET_NAME,
  type CommentItem,
  type CommentSet
} from "./commentTypes";

const COMMENTS_STORAGE_KEY = "sebastian.comments.v0";
const COMMENT_SETS_STORAGE_KEY = "sebastian.commentSets.v0";

export type CommentsRepository = {
  list: () => Promise<CommentItem[]>;
  listSets: () => Promise<CommentSet[]>;
  search: (query: string) => Promise<CommentItem[]>;
  save: (comment: CommentItem) => Promise<void>;
  saveSet: (commentSet: CommentSet) => Promise<void>;
  delete: (id: string) => Promise<void>;
  deleteSet: (id: string) => Promise<void>;
  markCopied: (id: string) => Promise<void>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

type StoredComment = Omit<CommentItem, "commentSetId"> & {
  commentSetId?: string;
};

const isComment = (value: unknown): value is StoredComment => {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    (value.commentSetId === undefined || typeof value.commentSetId === "string") &&
    typeof value.title === "string" &&
    typeof value.body === "string" &&
    typeof value.category === "string" &&
    isStringArray(value.tags) &&
    typeof value.isFavorite === "boolean" &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string" &&
    (value.lastUsedAt === null || typeof value.lastUsedAt === "string")
  );
};

const isCommentSet = (value: unknown): value is CommentSet => {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string" &&
    (value.lastUsedAt === null || typeof value.lastUsedAt === "string")
  );
};

export const createDefaultCommentSet = (now: string): CommentSet => ({
  id: DEFAULT_COMMENT_SET_ID,
  name: DEFAULT_COMMENT_SET_NAME,
  createdAt: now,
  updatedAt: now,
  lastUsedAt: null
});

export const normalizeComment = (comment: StoredComment): CommentItem => ({
  ...comment,
  commentSetId: comment.commentSetId || DEFAULT_COMMENT_SET_ID
});

const parseArray = <T>(raw: string | null, isItem: (value: unknown) => value is T): T[] => {
  if (!raw) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every(isItem) ? parsed : [];
  } catch (error) {
    console.warn("Stored comment data is corrupted. Falling back to an empty list.", error);
    return [];
  }
};

export const createLocalStorageCommentsRepository = (
  storage: Storage = window.localStorage,
  now: () => string = () => new Date().toISOString()
): CommentsRepository => {
  const readComments = (): CommentItem[] =>
    sortCommentsForList(parseArray(storage.getItem(COMMENTS_STORAGE_KEY), isComment).map(normalizeComment));
  const writeComments = (comments: CommentItem[]): void => {
    storage.setItem(COMMENTS_STORAGE_KEY, JSON.stringify(comments));
  };
  const readSets = (): CommentSet[] => {
    const sets = parseArray(storage.getItem(COMMENT_SETS_STORAGE_KEY), isCommentSet);

    if (sets.some((commentSet) => commentSet.id === DEFAULT_COMMENT_SET_ID)) {
      return sets;
    }

    return [createDefaultCommentSet(now()), ...sets];
  };
  const writeSets = (sets: CommentSet[]): void => {
    storage.setItem(COMMENT_SETS_STORAGE_KEY, JSON.stringify(sets));
  };

  return {
    async list() {
      return readComments();
    },
    async listSets() {
      return readSets();
    },
    async search(query) {
      return sortCommentsForList(readComments().filter((comment) => matchesCommentQuery(comment, query)));
    },
    async save(comment) {
      const comments = readComments();
      const existingIndex = comments.findIndex((candidate) => candidate.id === comment.id);

      if (existingIndex >= 0) {
        comments[existingIndex] = comment;
      } else {
        comments.push(comment);
      }

      writeComments(comments);
    },
    async saveSet(commentSet) {
      const sets = readSets();
      const existingIndex = sets.findIndex((candidate) => candidate.id === commentSet.id);

      if (existingIndex >= 0) {
        sets[existingIndex] = commentSet;
      } else {
        sets.push(commentSet);
      }

      writeSets(sets);
    },
    async delete(id) {
      writeComments(readComments().filter((comment) => comment.id !== id));
    },
    async deleteSet(id) {
      if (id === DEFAULT_COMMENT_SET_ID) {
        return;
      }

      writeSets(readSets().filter((commentSet) => commentSet.id !== id));
      writeComments(
        readComments().map((comment) =>
          comment.commentSetId === id ? { ...comment, commentSetId: DEFAULT_COMMENT_SET_ID } : comment
        )
      );
    },
    async markCopied(id) {
      writeComments(
        readComments().map((comment) =>
          comment.id === id ? { ...comment, lastUsedAt: now() } : comment
        )
      );
    }
  };
};

export const createSqliteCommentsRepository = (
  database: SebastianSqliteDatabase,
  now: () => string = () => new Date().toISOString()
): CommentsRepository => ({
  async list() {
    return sortCommentsForList(await database.listComments());
  },
  async listSets() {
    const sets = await database.listCommentSets();

    if (sets.some((commentSet) => commentSet.id === DEFAULT_COMMENT_SET_ID)) {
      return sets;
    }

    const defaultSet = createDefaultCommentSet(now());
    await database.saveCommentSet(defaultSet);
    return [defaultSet, ...sets];
  },
  async search(query) {
    return sortCommentsForList((await database.listComments()).filter((comment) => matchesCommentQuery(comment, query)));
  },
  save(comment) {
    return database.saveComment(comment);
  },
  saveSet(commentSet) {
    return database.saveCommentSet(commentSet);
  },
  delete(id) {
    return database.deleteComment(id);
  },
  deleteSet(id) {
    if (id === DEFAULT_COMMENT_SET_ID) {
      return Promise.resolve();
    }

    return database.deleteCommentSet(id);
  },
  markCopied(id) {
    return database.updateCommentLastUsedAt(id, now());
  }
});
