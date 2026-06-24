import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTauriSqliteDatabase, type AgentThreadForStorage, type DocumentText } from "./sqliteDatabase";
import type { CommentItem, CommentSet } from "../comments/commentTypes";

const tauriCoreMock = vi.hoisted(() => ({
  invoke: vi.fn(),
  isTauri: vi.fn()
}));

vi.mock("@tauri-apps/api/core", () => tauriCoreMock);

const sampleDocumentText = (overrides: Partial<DocumentText> = {}): DocumentText => ({
  assetId: "C:\\Docs\\lesson.docx",
  filePath: "C:\\Docs\\lesson.docx",
  extractedText: "本文",
  extractedAt: "2026-06-14T01:00:00.000Z",
  sourceModifiedAt: "2026-06-14T00:00:00.000Z",
  sourceSize: 128,
  status: "ready",
  errorMessage: null,
  ...overrides
});

const sampleComment = (overrides: Partial<CommentItem> = {}): CommentItem => ({
  id: "comment-1",
  commentSetId: "comment-set-uncategorized",
  title: "根拠が明確",
  body: "資料から読み取った根拠を使って説明できています。",
  category: "フィードバック",
  tags: ["資料読解", "根拠"],
  isFavorite: false,
  createdAt: "2026-06-15T00:00:00.000Z",
  updatedAt: "2026-06-15T00:00:00.000Z",
  lastUsedAt: null,
  ...overrides
});

const sampleCommentSet = (overrides: Partial<CommentSet> = {}): CommentSet => ({
  id: "comment-set-uncategorized",
  name: "未分類",
  createdAt: "2026-06-15T00:00:00.000Z",
  updatedAt: "2026-06-15T00:00:00.000Z",
  lastUsedAt: null,
  ...overrides
});

const sampleAgentThread = (overrides: Partial<AgentThreadForStorage> = {}): AgentThreadForStorage => ({
  id: "thread-1",
  materialSetId: "set-bio",
  title: "生物の相談",
  messages: [
    {
      id: "message-1",
      role: "user",
      content: "問いを作って",
      createdAt: "2026-06-16T00:00:00.000Z"
    }
  ],
  answerDraft: "問い候補",
  instructions: "",
  createdAt: "2026-06-16T00:00:00.000Z",
  updatedAt: "2026-06-16T00:01:00.000Z",
  ...overrides
});

describe("createTauriSqliteDatabase document text API", () => {
  beforeEach(() => {
    tauriCoreMock.invoke.mockReset();
    tauriCoreMock.isTauri.mockReset();
  });

  it("gets a stored document text by file path", async () => {
    tauriCoreMock.invoke.mockResolvedValue(sampleDocumentText());
    const database = createTauriSqliteDatabase(() => "2026-06-14T02:00:00.000Z");

    await expect(database.getDocumentText("C:\\Docs\\lesson.docx")).resolves.toEqual(sampleDocumentText());

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_get_document_text", {
      filePath: "C:\\Docs\\lesson.docx"
    });
  });

  it("lists stored document texts", async () => {
    tauriCoreMock.invoke.mockResolvedValue([sampleDocumentText()]);
    const database = createTauriSqliteDatabase();

    await expect(database.listDocumentTexts()).resolves.toEqual([sampleDocumentText()]);

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_list_document_texts");
  });

  it("asks Tauri to extract one document text with the current timestamp", async () => {
    tauriCoreMock.invoke.mockResolvedValue(sampleDocumentText());
    const database = createTauriSqliteDatabase(() => "2026-06-14T02:00:00.000Z");

    await database.extractDocumentText({
      id: "C:\\Docs\\lesson.docx",
      filePath: "C:\\Docs\\lesson.docx",
      fileName: "lesson.docx",
      parentPath: "C:\\Docs",
      parentFolderName: "Docs",
      extension: ".docx",
      modifiedAt: "2026-06-14T00:00:00.000Z",
      size: 128
    });

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_extract_document_text", {
      asset: {
        id: "C:\\Docs\\lesson.docx",
        filePath: "C:\\Docs\\lesson.docx",
        fileName: "lesson.docx",
        parentPath: "C:\\Docs",
        parentFolderName: "Docs",
        extension: ".docx",
        modifiedAt: "2026-06-14T00:00:00.000Z",
        size: 128
      },
      extractedAt: "2026-06-14T02:00:00.000Z"
    });
  });

  it("asks Tauri to refresh every document text with the current timestamp", async () => {
    tauriCoreMock.invoke.mockResolvedValue([sampleDocumentText()]);
    const database = createTauriSqliteDatabase(() => "2026-06-14T02:00:00.000Z");
    const asset = {
      id: "C:\\Docs\\lesson.docx",
      filePath: "C:\\Docs\\lesson.docx",
      fileName: "lesson.docx",
      parentPath: "C:\\Docs",
      parentFolderName: "Docs",
      extension: ".docx",
      modifiedAt: "2026-06-14T00:00:00.000Z",
      size: 128
    };

    await database.refreshDocumentTexts([asset]);

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_refresh_document_texts", {
      assets: [asset],
      extractedAt: "2026-06-14T02:00:00.000Z"
    });
  });

  it("asks Tauri to refresh document texts only for specified folders", async () => {
    tauriCoreMock.invoke.mockResolvedValue([sampleDocumentText()]);
    const database = createTauriSqliteDatabase(() => "2026-06-14T02:00:00.000Z");
    const asset = {
      id: "C:\\BioDocs\\lesson.docx",
      filePath: "C:\\BioDocs\\lesson.docx",
      fileName: "lesson.docx",
      parentPath: "C:\\BioDocs",
      parentFolderName: "BioDocs",
      extension: ".docx",
      modifiedAt: "2026-06-14T00:00:00.000Z",
      size: 128
    };

    await database.refreshDocumentTextsForFolders(["C:\\BioDocs"], [asset]);

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_refresh_document_texts_for_folders", {
      folderPaths: ["C:\\BioDocs"],
      assets: [asset],
      extractedAt: "2026-06-14T02:00:00.000Z"
    });
  });
});

describe("createTauriSqliteDatabase comments API", () => {
  beforeEach(() => {
    tauriCoreMock.invoke.mockReset();
    tauriCoreMock.isTauri.mockReset();
  });

  it("lists, saves, deletes, and marks copied comments through Tauri commands", async () => {
    tauriCoreMock.invoke.mockResolvedValueOnce([sampleComment()]).mockResolvedValue(undefined);
    const database = createTauriSqliteDatabase();

    await expect(database.listComments()).resolves.toEqual([sampleComment()]);
    await database.saveComment(sampleComment({ id: "comment-2" }));
    await database.updateCommentLastUsedAt("comment-1", "2026-06-15T02:00:00.000Z");
    await database.deleteComment("comment-1");

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_list_comments");
    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_save_comment", {
      comment: sampleComment({ id: "comment-2" })
    });
    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_update_comment_last_used_at", {
      id: "comment-1",
      lastUsedAt: "2026-06-15T02:00:00.000Z"
    });
    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_delete_comment", { id: "comment-1" });
  });

  it("lists, saves, and deletes comment sets through Tauri commands", async () => {
    tauriCoreMock.invoke.mockResolvedValueOnce([sampleCommentSet()]).mockResolvedValue(undefined);
    const database = createTauriSqliteDatabase();
    const reportSet = sampleCommentSet({ id: "comment-set-report", name: "レポート採点" });

    await expect(database.listCommentSets()).resolves.toEqual([sampleCommentSet()]);
    await database.saveCommentSet(reportSet);
    await database.deleteCommentSet("comment-set-report");

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_list_comment_sets");
    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_save_comment_set", {
      commentSet: reportSet
    });
    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_delete_comment_set", {
      id: "comment-set-report"
    });
    expect(tauriCoreMock.invoke).not.toHaveBeenCalledWith("sqlite_add_material_set_part", expect.anything());
  });
});

describe("createTauriSqliteDatabase AGENT chat API", () => {
  beforeEach(() => {
    tauriCoreMock.invoke.mockReset();
    tauriCoreMock.isTauri.mockReset();
  });

  it("lists, saves, and physically deletes AGENT chats by material set", async () => {
    tauriCoreMock.invoke.mockResolvedValueOnce([sampleAgentThread()]).mockResolvedValue(undefined);
    const database = createTauriSqliteDatabase();

    await expect(database.listAgentThreads("set-bio")).resolves.toEqual([sampleAgentThread()]);
    await database.saveAgentThread(sampleAgentThread({ id: "thread-2" }));
    await database.deleteAgentThread("thread-1");

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_list_agent_threads", {
      materialSetId: "set-bio"
    });
    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_save_agent_thread", {
      thread: sampleAgentThread({ id: "thread-2" })
    });
    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("sqlite_delete_agent_thread", {
      id: "thread-1"
    });
  });
});
