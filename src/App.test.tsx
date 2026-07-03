import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const stylesCss = readFileSync("src/styles.css", "utf-8");

const tauriCoreMock = vi.hoisted(() => ({
  convertFileSrc: vi.fn((filePath: string) => `asset://${filePath}`),
  invoke: vi.fn(),
  isTauri: vi.fn()
}));

vi.mock("@tauri-apps/api/core", () => tauriCoreMock);

const sampleImage = {
  id: "C:\\Images\\photo-a.jpg",
  fileName: "photo-a.jpg",
  filePath: "C:\\Images\\photo-a.jpg",
  parentPath: "C:\\Images",
  parentFolderName: "Images",
  extension: ".jpg",
  modifiedAt: "2026-06-12T00:00:00.000Z",
  kind: "image"
};

const secondSampleImage = {
  id: "C:\\Images\\photo-b.png",
  fileName: "photo-b.png",
  filePath: "C:\\Images\\photo-b.png",
  parentPath: "C:\\Images",
  parentFolderName: "Images",
  extension: ".png",
  modifiedAt: "2026-06-11T00:00:00.000Z",
  kind: "image"
};

const samplePdfDocument = {
  id: "C:\\Docs\\Biology\\photosynthesis.pdf",
  fileName: "photosynthesis.pdf",
  filePath: "C:\\Docs\\Biology\\photosynthesis.pdf",
  parentPath: "C:\\Docs\\Biology",
  parentFolderName: "Biology",
  extension: ".pdf",
  modifiedAt: "2026-06-12T00:00:00.000Z",
  kind: "document"
};

const sampleDocxDocument = {
  id: "C:\\Docs\\History\\edo-print.docx",
  fileName: "edo-print.docx",
  filePath: "C:\\Docs\\History\\edo-print.docx",
  parentPath: "C:\\Docs\\History",
  parentFolderName: "History",
  extension: ".docx",
  modifiedAt: "2026-06-11T00:00:00.000Z",
  kind: "document"
};

const getPreviewSection = (): HTMLElement => {
  const heading = screen.getByRole("heading", { name: "プレビュー" });
  const section = heading.closest("section");

  if (!(section instanceof HTMLElement)) {
    throw new Error("Preview section was not found");
  }

  return section;
};

const getImagePreviewPanel = (): HTMLElement => {
  const panel = getPreviewSection().querySelector(".imagePreviewPanel");

  if (!(panel instanceof HTMLElement)) {
    throw new Error("Image preview panel was not found");
  }

  return panel;
};

const switchSearchTargetToParts = async (): Promise<void> => {
  fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "parts" } });
  await screen.findAllByText("導入の問い");
};

const waitForInitialAppLoad = async (): Promise<void> => {
  await waitFor(() => expect(window.localStorage.getItem("sebastian.parts.v0")).not.toBeNull());
};

const openAgentChatMenu = (): HTMLElement => {
  const chatButton = screen.getByRole("button", { name: "AGENTチャット" });
  fireEvent.click(chatButton);
  return screen.getByRole("listbox", { name: "AGENTチャット一覧" });
};

describe("App", () => {
  beforeEach(() => {
    window.localStorage.clear();
    tauriCoreMock.convertFileSrc.mockClear();
    tauriCoreMock.invoke.mockReset();
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "scan_document_folder") {
        return Promise.resolve([]);
      }

      if (command === "codex_agent_turn") {
        return Promise.resolve("Codex回答");
      }

      if (command === "codex_agent_diagnostics") {
        return Promise.resolve("Codex接続の準備ができています。\n使用中: C:\\Users\\teacher\\AppData\\Roaming\\npm\\codex.cmd");
      }

      return Promise.resolve(null);
    });
    tauriCoreMock.isTauri.mockReset();
    tauriCoreMock.isTauri.mockReturnValue(true);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi.fn().mockResolvedValue(undefined)
      }
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("renders a compact candidate search panel without the assistant memo UI", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    expect(screen.queryByRole("heading", { name: "Sebastian" })).not.toBeInTheDocument();
    expect(screen.queryByText("準備完了")).not.toBeInTheDocument();
    const commentModeButton = screen.getByRole("button", { name: "コメント" });
    const localModeButton = screen.getByRole("button", { name: "ローカル検索" });
    const agentModeButton = screen.getByRole("button", { name: "AGENT" });
    expect(commentModeButton).toHaveAttribute("aria-pressed", "false");
    expect(commentModeButton).toHaveAttribute("title", "コメント");
    expect(commentModeButton).not.toHaveTextContent("コメント");
    expect(localModeButton).toHaveAttribute("aria-pressed", "true");
    expect(localModeButton).toHaveAttribute("title", "ローカル検索");
    expect(localModeButton).not.toHaveTextContent("ローカル検索");
    expect(agentModeButton).toHaveAttribute("aria-pressed", "false");
    expect(agentModeButton).toHaveAttribute("title", "AGENT");
    expect(agentModeButton).not.toHaveTextContent("AGENT");
    expect(screen.getByRole("region", { name: "候補検索" })).toBeInTheDocument();
    const searchTargetSelect = screen.getByRole("combobox", { name: "検索対象" });
    expect(searchTargetSelect).toHaveClass("searchTargetSelect");
    expect(searchTargetSelect).toHaveValue("images");
    expect(within(searchTargetSelect).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "画像",
      "文書",
      "パーツ"
    ]);
    expect(screen.getByRole("textbox", { name: "候補検索" })).toHaveClass("searchInput");
    expect(screen.getByRole("heading", { name: "プレビュー" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "AGENTへ送る" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "コピー" })).toBeInTheDocument();
    const reloadButton = screen.getByRole("button", { name: "再読込" });
    expect(reloadButton).toHaveClass("iconOnlyButton");
    expect(reloadButton).not.toHaveTextContent("再読込");
    const materialFolderButton = screen.getByRole("button", { name: "教材フォルダ" });
    expect(materialFolderButton).toHaveClass("iconOnlyButton");
    expect(materialFolderButton).toHaveAttribute("title", "教材フォルダ");
    expect(materialFolderButton).not.toHaveTextContent("教材フォルダ");
    expect(screen.queryByRole("button", { name: "本文をコピー" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "新規" })).not.toBeInTheDocument();
    expect(screen.getByText("教材フォルダを追加してください。")).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /候補:/ })).toHaveLength(0);

    fireEvent.change(searchTargetSelect, { target: { value: "parts" } });
    const addPartButton = await screen.findByRole("button", { name: "パーツ追加" });
    expect(addPartButton).toHaveClass("iconOnlyButton");
    expect(addPartButton.querySelector(".lucide-plus")).not.toBeNull();
    expect(addPartButton.querySelector(".lucide-file-plus-2")).toBeNull();

    expect(screen.queryByRole("heading", { name: "パーツ検索" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "パーツ候補" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "作成支援メモ" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "確認問題を作る" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "タイトル" })).not.toBeInTheDocument();
  });

  it("creates, searches, edits, copies, and deletes comments in comment mode", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "コメント" }));

    expect(screen.getByRole("region", { name: "コメント検索" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "教材セット" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "教材セット追加" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "教材セット編集" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "教材セット削除" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "教材フォルダ" })).not.toBeInTheDocument();
    expect(screen.getByText("このコメントセットにコメントはありません")).toBeInTheDocument();
    const newCommentButton = screen.getByRole("button", { name: "新規コメント" });
    expect(newCommentButton).toHaveClass("iconOnlyButton");
    expect(newCommentButton).toHaveAttribute("title", "新規コメント");
    expect(newCommentButton).not.toHaveTextContent("新規コメント");
    const duplicateModeButton = screen.getByRole("button", { name: "コメント複製モード" });
    expect(duplicateModeButton).toHaveClass("iconOnlyButton");
    expect(duplicateModeButton).toHaveAttribute("aria-pressed", "false");
    expect(duplicateModeButton).not.toHaveTextContent("コメント複製モード");
    expect(screen.queryByRole("combobox", { name: "コメント複製先" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "複製モード終了" })).not.toBeInTheDocument();
    fireEvent.click(newCommentButton);
    fireEvent.change(screen.getByRole("textbox", { name: "コメント本文" }), {
      target: { value: "資料から読み取った根拠を使って説明できています。" }
    });
    const favoriteButton = screen.getByRole("button", { name: "お気に入りにする" });
    expect(favoriteButton).toHaveTextContent("☆");
    expect(favoriteButton).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "コメントを保存" })).toHaveClass("iconOnlyButton");
    expect(screen.getByRole("button", { name: "コメントを削除" })).toHaveClass("iconOnlyButton");
    expect(screen.getByRole("button", { name: "キャンセル" })).toHaveClass("iconOnlyButton");
    fireEvent.click(favoriteButton);
    expect(screen.getByRole("button", { name: "お気に入りを解除" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "コメントを保存" }));

    expect(
      await screen.findByRole("button", { name: "コメント: 資料から読み取った根拠を使って説明できています。" })
    ).toBeInTheDocument();
    expect(screen.getByText("資料から読み取った根拠を使って説明できています。")).toBeInTheDocument();
    expect(screen.getByText("★")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "このコメントを複製" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox", { name: "コメント検索" }), { target: { value: "資料 根拠" } });
    const searchedComment = screen.getByRole("button", {
      name: "コメント: 資料から読み取った根拠を使って説明できています。"
    });
    expect(searchedComment).toBeInTheDocument();
    const highlightedTerms = Array.from(searchedComment.querySelectorAll("mark.queryHighlight")).map(
      (element) => element.textContent
    );
    expect(highlightedTerms).toEqual(["資料", "根拠"]);
    const commentCopyButton = screen.getByRole("button", { name: "コメントをコピー: 資料から読み取った根拠を使って説明できています。" });
    fireEvent.click(commentCopyButton);
    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith("資料から読み取った根拠を使って説明できています。")
    );
    expect(screen.getByRole("button", { name: "コピーしました" })).toBeInTheDocument();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1100));
    });
    expect(screen.getByRole("button", { name: "コメントをコピー: 資料から読み取った根拠を使って説明できています。" })).toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox", { name: "コメント検索" }), { target: { value: "not-found" } });
    expect(screen.queryByRole("button", { name: "コメント: 資料から読み取った根拠を使って説明できています。" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "コメント検索" }), { target: { value: "" } });

    fireEvent.click(screen.getByRole("button", { name: "コメント: 資料から読み取った根拠を使って説明できています。" }));
    expect(screen.queryByRole("textbox", { name: "コメント本文" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "コメント: 資料から読み取った根拠を使って説明できています。" }).closest(".commentRow")).toHaveClass("selected");
    const editCommentButton = screen.getByRole("button", { name: "コメントを編集" });
    expect(editCommentButton).toHaveClass("iconOnlyButton");
    fireEvent.click(editCommentButton);
    const editFavoriteButton = await screen.findByRole("button", { name: "お気に入りを解除" });
    expect(editFavoriteButton).toHaveTextContent("★");
    expect(editFavoriteButton).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(await screen.findByRole("textbox", { name: "コメント本文" }), {
      target: { value: "根拠が明確です。" }
    });
    fireEvent.click(screen.getByRole("button", { name: "コメントを保存" }));
    expect(await screen.findByRole("button", { name: "コメント: 根拠が明確です。" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "コメント: 根拠が明確です。" }));
    fireEvent.click(screen.getByRole("button", { name: "コメントを編集" }));
    fireEvent.click(await screen.findByRole("button", { name: "コメントを削除" }));

    expect(await screen.findByText("このコメントセットにコメントはありません")).toBeInTheDocument();
  });

  it("uses the remaining window height for the comment list in comment mode", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "コメント" }));

    const shell = screen.getByRole("main");
    const commentPanel = screen.getByRole("region", { name: "コメント検索" });
    const commentList = commentPanel.querySelector(".commentList");
    const commentListRule = stylesCss.match(/\.commentList\s*\{[\s\S]*?\}/)?.[0] ?? "";

    expect(shell).toHaveClass("commentModeShell");
    expect(stylesCss).toMatch(/\.commentModeShell\s*\{[\s\S]*display:\s*flex;[\s\S]*height:\s*100vh;/);
    expect(stylesCss).toMatch(/\.commentModeShell\s+\.commentPanel\s*\{[\s\S]*flex:\s*1 1 auto;/);
    expect(commentList).toBeInstanceOf(HTMLElement);
    expect(commentListRule).toContain("flex: 1 1 auto;");
    expect(commentListRule).not.toContain("max-height");
  });

  it("renders compact one-line comment rows with the full body available on hover", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "コメント" }));
    fireEvent.click(screen.getByRole("button", { name: "新規コメント" }));
    const fullBody =
      "観察結果と資料中の数値を結び付けて説明できています。次は理由を一文で整理して、結論をより短く書いてみましょう。";
    fireEvent.change(screen.getByRole("textbox", { name: "コメント本文" }), {
      target: { value: fullBody }
    });
    fireEvent.click(screen.getByRole("button", { name: "コメントを保存" }));

    const commentButton = await screen.findByRole("button", {
      name: "コメント: 観察結果と資料中の数値を結び付けて説明できています。次は理由を一文で整理して、結論をより短く書いてみましょう。"
    });
    const commentListRule = stylesCss.match(/\.commentList\s*\{[\s\S]*?\}/)?.[0] ?? "";
    const commentRowRule = stylesCss.match(/\.commentRow\s*\{[\s\S]*?\}/)?.[0] ?? "";
    const commentIconRule = stylesCss.match(/\.commentRow \.iconOnlyButton\s*\{[\s\S]*?\}/)?.[0] ?? "";
    const commentButtonRule = stylesCss.match(/\.commentRowBody\s*\{[\s\S]*?\}/)?.[0] ?? "";
    const commentTextRule = stylesCss.match(/\.commentRowMain strong\s*\{[\s\S]*?\}/)?.[0] ?? "";

    expect(commentButton).toHaveAttribute("title", fullBody);
    expect(commentListRule).toContain("align-content: start;");
    expect(commentRowRule).toContain("min-height: 30px;");
    expect(commentRowRule).toContain("padding: 1px 3px;");
    expect(commentIconRule).toContain("height: 24px;");
    expect(commentIconRule).toContain("padding: 0;");
    expect(commentButtonRule).toContain("align-items: center;");
    expect(commentTextRule).toContain("overflow: hidden;");
    expect(commentTextRule).toContain("text-overflow: ellipsis;");
    expect(commentTextRule).toContain("white-space: nowrap;");
  });

  it("does not save an empty comment body", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "コメント" }));
    fireEvent.click(screen.getByRole("button", { name: "新規コメント" }));
    fireEvent.change(screen.getByRole("textbox", { name: "コメント本文" }), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "コメントを保存" }));

    expect(JSON.parse(window.localStorage.getItem("sebastian.comments.v0") ?? "[]")).toEqual([]);
    expect(screen.getByRole("textbox", { name: "コメント本文" })).toHaveValue("   ");
    expect(screen.getByText("このコメントセットにコメントはありません")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "コメントをコピー: コメント本文なし" })).not.toBeInTheDocument();
  });

  it("bulk adds trimmed comments to the selected comment set without overwriting existing comments", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "コメント" }));
    fireEvent.click(screen.getByRole("button", { name: "新規コメント" }));
    fireEvent.change(screen.getByRole("textbox", { name: "コメント本文" }), { target: { value: "既存コメント" } });
    fireEvent.click(screen.getByRole("button", { name: "コメントを保存" }));
    expect(await screen.findByRole("button", { name: "コメント: 既存コメント" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "コメントセット追加" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "コメントセット名" }), {
      target: { value: "レポート採点" }
    });
    fireEvent.click(screen.getByRole("button", { name: "コメントセット保存" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "コメントセット名" })).not.toBeInTheDocument());
    const reportSetId = (screen.getByRole("combobox", { name: "コメントセット" }) as HTMLSelectElement).value;

    const bulkAddButton = screen.getByRole("button", { name: "コメント一括追加" });
    expect(bulkAddButton).toHaveClass("iconOnlyButton");
    expect(bulkAddButton).toHaveAttribute("title", "コメント一括追加");
    expect(bulkAddButton).not.toHaveTextContent("コメント一括追加");
    expect(bulkAddButton.querySelector(".lucide-list-plus")).not.toBeNull();
    fireEvent.click(bulkAddButton);
    expect(screen.queryByRole("textbox", { name: "コメント本文" })).not.toBeInTheDocument();
    const bulkTextarea = screen.getByRole("textbox", { name: "コメント一括入力" });
    expect(bulkTextarea).toHaveAttribute("placeholder", "1行につき1コメントとして追加します\n空行は無視されます");
    fireEvent.change(bulkTextarea, {
      target: { value: "  観点Aのコメント  \n\n観点Bのコメント\n   \n観点Cのコメント" }
    });
    fireEvent.click(screen.getByRole("button", { name: "追加" }));

    expect(await screen.findByText("3件のコメントを追加しました")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "コメント一括入力" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "コメント: 観点Aのコメント" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "コメント: 観点Bのコメント" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "コメント: 観点Cのコメント" }).closest(".commentRow")).toHaveClass("selected");

    fireEvent.change(screen.getByRole("combobox", { name: "コメントセット" }), {
      target: { value: "comment-set-uncategorized" }
    });
    expect(await screen.findByRole("button", { name: "コメント: 既存コメント" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "コメント: 観点Aのコメント" })).not.toBeInTheDocument();

    const storedComments = JSON.parse(window.localStorage.getItem("sebastian.comments.v0") ?? "[]") as Array<{
      id: string;
      body: string;
      category: string;
      commentSetId: string;
      isFavorite: boolean;
      tags: string[];
    }>;
    const reportComments = storedComments.filter((comment) => comment.commentSetId === reportSetId);
    expect(storedComments).toHaveLength(4);
    expect(new Set(storedComments.map((comment) => comment.id)).size).toBe(4);
    expect(reportComments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ body: "観点Aのコメント", category: "", isFavorite: false, tags: [] }),
        expect.objectContaining({ body: "観点Bのコメント", category: "", isFavorite: false, tags: [] }),
        expect.objectContaining({ body: "観点Cのコメント", category: "", isFavorite: false, tags: [] })
      ])
    );
  });

  it("does not save bulk comments when there are no valid lines", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "コメント" }));
    fireEvent.click(screen.getByRole("button", { name: "コメント一括追加" }));
    fireEvent.change(screen.getByRole("textbox", { name: "コメント一括入力" }), {
      target: { value: "   \n\t\n" }
    });
    fireEvent.click(screen.getByRole("button", { name: "追加" }));

    expect(JSON.parse(window.localStorage.getItem("sebastian.comments.v0") ?? "[]")).toEqual([]);
    expect(screen.getByRole("textbox", { name: "コメント一括入力" })).toHaveValue("   \n\t\n");
    expect(screen.getByText("追加するコメントがありません")).toBeInTheDocument();
    expect(screen.getByText("このコメントセットにコメントはありません")).toBeInTheDocument();
  });

  it("creates consecutive comments without overwriting the selected comment", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "コメント" }));
    fireEvent.click(screen.getByRole("button", { name: "新規コメント" }));
    expect(screen.getByRole("textbox", { name: "コメント本文" })).toHaveValue("");
    expect(screen.getByRole("button", { name: "コメントを削除" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "コメント本文" }), { target: { value: "一件目のコメント" } });
    fireEvent.click(screen.getByRole("button", { name: "コメントを保存" }));
    expect(await screen.findByRole("button", { name: "コメント: 一件目のコメント" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "新規コメント" }));
    expect(screen.getByRole("textbox", { name: "コメント本文" })).toHaveValue("");
    fireEvent.change(screen.getByRole("textbox", { name: "コメント本文" }), { target: { value: "二件目のコメント" } });
    fireEvent.click(screen.getByRole("button", { name: "コメントを保存" }));

    expect(await screen.findByRole("button", { name: "コメント: 二件目のコメント" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "コメント: 一件目のコメント" })).toBeInTheDocument();
    const storedComments = JSON.parse(window.localStorage.getItem("sebastian.comments.v0") ?? "[]") as Array<{
      body: string;
      commentSetId: string;
    }>;
    expect(storedComments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ body: "一件目のコメント", commentSetId: "comment-set-uncategorized" }),
        expect.objectContaining({ body: "二件目のコメント", commentSetId: "comment-set-uncategorized" })
      ])
    );
    expect(storedComments).toHaveLength(2);
  });

  it("keeps consecutive new comments in the selected comment set", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "コメント" }));
    fireEvent.click(screen.getByRole("button", { name: "コメントセット追加" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "コメントセット名" }), {
      target: { value: "レポート採点" }
    });
    fireEvent.click(screen.getByRole("button", { name: "コメントセット保存" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "コメントセット名" })).not.toBeInTheDocument());
    const reportSetId = (screen.getByRole("combobox", { name: "コメントセット" }) as HTMLSelectElement).value;

    fireEvent.click(screen.getByRole("button", { name: "新規コメント" }));
    fireEvent.change(screen.getByRole("textbox", { name: "コメント本文" }), { target: { value: "観点Aのコメント" } });
    fireEvent.click(screen.getByRole("button", { name: "コメントを保存" }));
    expect(await screen.findByRole("button", { name: "コメント: 観点Aのコメント" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "新規コメント" }));
    fireEvent.change(screen.getByRole("textbox", { name: "コメント本文" }), { target: { value: "観点Bのコメント" } });
    fireEvent.click(screen.getByRole("button", { name: "コメントを保存" }));

    expect(await screen.findByRole("button", { name: "コメント: 観点Bのコメント" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "コメント: 観点Aのコメント" })).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "コメントセット" }), {
      target: { value: "comment-set-uncategorized" }
    });
    expect(await screen.findByText("このコメントセットにコメントはありません")).toBeInTheDocument();

    const storedComments = JSON.parse(window.localStorage.getItem("sebastian.comments.v0") ?? "[]") as Array<{
      body: string;
      commentSetId: string;
    }>;
    expect(storedComments.filter((comment) => comment.commentSetId === reportSetId)).toHaveLength(2);
  });

  it("organizes comments by comment set and duplicates comments independently across sets", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "コメント" }));
    fireEvent.click(screen.getByRole("button", { name: "新規コメント" }));
    fireEvent.change(screen.getByRole("textbox", { name: "コメント本文" }), { target: { value: "全体で使うコメント" } });
    fireEvent.click(screen.getByRole("button", { name: "コメントを保存" }));

    fireEvent.click(screen.getByRole("button", { name: "コメントセット追加" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "コメントセット名" }), {
      target: { value: "レポート採点" }
    });
    fireEvent.click(screen.getByRole("button", { name: "コメントセット保存" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "コメントセット名" })).not.toBeInTheDocument());
    const reportSetId = (screen.getByRole("combobox", { name: "コメントセット" }) as HTMLSelectElement).value;

    expect(await screen.findByText("このコメントセットにコメントはありません")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "新規コメント" }));
    fireEvent.change(screen.getByRole("textbox", { name: "コメント本文" }), { target: { value: "観察結果に触れています。" } });
    fireEvent.click(screen.getByRole("button", { name: "コメントを保存" }));

    expect(await screen.findByRole("button", { name: "コメント: 観察結果に触れています。" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "コメント: 全体で使うコメント" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "コメントセット" }), {
      target: { value: "comment-set-uncategorized" }
    });
    expect(await screen.findByRole("button", { name: "コメント: 全体で使うコメント" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "コメント: 観察結果に触れています。" })).not.toBeInTheDocument();

    expect(screen.queryByRole("combobox", { name: "コメント複製先" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "このコメントを複製" })).not.toBeInTheDocument();
    const duplicateModeButton = screen.getByRole("button", { name: "コメント複製モード" });
    expect(duplicateModeButton).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(duplicateModeButton);
    expect(duplicateModeButton).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "複製モード終了" })).toHaveClass("iconOnlyButton");
    expect(screen.getByRole("combobox", { name: "コメント複製先" })).toHaveValue(reportSetId);
    const duplicateButton = screen.getByRole("button", { name: "このコメントを複製" });
    expect(duplicateButton).toHaveClass("iconOnlyButton");
    fireEvent.change(screen.getByRole("combobox", { name: "コメント複製先" }), { target: { value: reportSetId } });
    fireEvent.click(duplicateButton);
    expect(screen.getByRole("button", { name: "コメント複製モード" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.change(screen.getByRole("combobox", { name: "コメントセット" }), { target: { value: reportSetId } });
    expect(await screen.findByRole("button", { name: "コメント: 観察結果に触れています。" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "コメント: 全体で使うコメント" })).toBeInTheDocument();
  });

  it("shows duplicate mode without a destination when there is no other comment set", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "コメント" }));
    fireEvent.click(screen.getByRole("button", { name: "新規コメント" }));
    fireEvent.change(screen.getByRole("textbox", { name: "コメント本文" }), { target: { value: "単独セットのコメント" } });
    fireEvent.click(screen.getByRole("button", { name: "コメントを保存" }));
    expect(await screen.findByRole("button", { name: "コメント: 単独セットのコメント" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "コメント複製モード" }));

    expect(screen.getByText("複製先がありません")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "コメント複製先" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "このコメントを複製" })).toBeDisabled();
  });

  it("adds a document folder, lists PDF and docx documents, previews metadata, and opens the selected document", async () => {
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "select_image_folder") {
        return Promise.resolve("C:\\Docs");
      }

      if (command === "scan_document_folder") {
        return Promise.resolve([samplePdfDocument, sampleDocxDocument]);
      }

      if (command === "open_document_file") {
        return Promise.resolve(undefined);
      }

      return Promise.resolve(null);
    });
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });

    const materialFolderButton = screen.getByRole("button", { name: "教材フォルダ" });
    expect(materialFolderButton).toHaveClass("iconOnlyButton");
    expect(materialFolderButton).not.toHaveTextContent("教材フォルダ");
    expect(screen.getByText("教材フォルダを追加してください。")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "教材フォルダ" }));

    expect(await screen.findByRole("button", { name: "文書候補: photosynthesis.pdf" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "文書候補: edo-print.docx" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "AGENTへ送る: photosynthesis.pdf" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "コピー: photosynthesis.pdf" })).not.toBeInTheDocument();
    expect(screen.queryByText("C:\\Docs")).not.toBeInTheDocument();

    const preview = getPreviewSection();
    expect(within(preview).getByRole("heading", { name: "photosynthesis.pdf" })).toBeInTheDocument();
    expect(within(preview).getByRole("button", { name: "AGENTへ送る" })).toBeInTheDocument();
    expect(within(preview).getByRole("button", { name: "コピー" })).toBeInTheDocument();
    expect(within(preview).getByText("Biology")).toBeInTheDocument();
    expect(within(preview).getByText(".pdf")).toBeInTheDocument();
    expect(within(preview).getByText(new Date(samplePdfDocument.modifiedAt).toLocaleDateString("ja-JP"))).toBeInTheDocument();
    expect(within(preview).queryByText("C:\\Docs\\Biology")).not.toBeInTheDocument();

    fireEvent.click(within(preview).getByRole("button", { name: "コピー" }));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith("C:\\Docs\\Biology\\photosynthesis.pdf"));
    expect(within(preview).getByRole("button", { name: "コピーしました" })).toBeInTheDocument();

    fireEvent.click(within(preview).getByRole("button", { name: "外部で開く" }));

    await waitFor(() =>
      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("open_document_file", {
        filePath: "C:\\Docs\\Biology\\photosynthesis.pdf"
      })
    );

    fireEvent.click(within(preview).getByRole("button", { name: "AGENTへ送る" }));
    expect(screen.getByRole("button", { name: "AGENT" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("textbox", { name: "AGENT入力" })).toHaveValue(
      "添付文書: photosynthesis.pdf\nC:\\Docs\\Biology\\photosynthesis.pdf\n\nここに指示を書く"
    );
  });

  it("adds one material folder and indexes both images and documents from it", async () => {
    const materialImage = {
      ...sampleImage,
      id: "C:\\Materials\\Biology\\cell.jpg",
      fileName: "cell.jpg",
      filePath: "C:\\Materials\\Biology\\cell.jpg",
      parentPath: "C:\\Materials\\Biology",
      parentFolderName: "Biology"
    };
    const materialDocument = {
      ...samplePdfDocument,
      id: "C:\\Materials\\Biology\\photosynthesis.pdf",
      filePath: "C:\\Materials\\Biology\\photosynthesis.pdf",
      parentPath: "C:\\Materials\\Biology",
      parentFolderName: "Biology"
    };
    tauriCoreMock.invoke.mockImplementation((command: string, args?: { folderPath?: string }) => {
      if (command === "select_image_folder") {
        return Promise.resolve("C:\\Materials\\Biology");
      }

      if (command === "scan_image_folder") {
        return Promise.resolve(args?.folderPath === "C:\\Materials\\Biology" ? [materialImage] : []);
      }

      if (command === "scan_document_folder") {
        return Promise.resolve(args?.folderPath === "C:\\Materials\\Biology" ? [materialDocument] : []);
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "教材フォルダ" }));

    expect(await screen.findByRole("button", { name: "画像候補: cell.jpg" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });
    expect(await screen.findByRole("button", { name: "文書候補: photosynthesis.pdf" })).toBeInTheDocument();
    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("scan_image_folder", { folderPath: "C:\\Materials\\Biology" });
    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("scan_document_folder", { folderPath: "C:\\Materials\\Biology" });
  });

  it("shows compact material folder controls and summaries in the material set editor", async () => {
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "select_image_folder") {
        const selectCount = tauriCoreMock.invoke.mock.calls.filter(([calledCommand]) => calledCommand === command).length;
        return Promise.resolve(selectCount === 1 ? "C:\\Materials\\Biology\\" : "/Users/teacher/Materials/Chemistry");
      }

      if (command === "scan_image_folder" || command === "scan_document_folder") {
        return Promise.resolve([]);
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "教材セット追加" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "教材セット名" }), { target: { value: "生物基礎" } });
    fireEvent.click(screen.getByRole("button", { name: "教材セット保存" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "教材セット名" })).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "教材フォルダ" }));
    await waitFor(() =>
      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("scan_image_folder", { folderPath: "C:\\Materials\\Biology\\" })
    );
    fireEvent.click(screen.getByRole("button", { name: "教材フォルダ" }));
    await waitFor(() =>
      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("scan_image_folder", {
        folderPath: "/Users/teacher/Materials/Chemistry"
      })
    );

    fireEvent.click(screen.getByRole("button", { name: "教材セット編集" }));

    const assignFolderButton = await screen.findByRole("button", { name: "教材フォルダ指定" });
    expect(assignFolderButton).toHaveClass("iconOnlyButton");
    expect(assignFolderButton).toHaveAttribute("title", "教材フォルダ指定");
    expect(assignFolderButton).not.toHaveTextContent("教材フォルダ指定");
    expect(screen.getByText("Chemistry")).toBeInTheDocument();
    expect(screen.queryByText("Biology ほか1件")).not.toBeInTheDocument();
    expect(screen.queryByText("C:\\Materials\\Biology\\")).not.toBeInTheDocument();
    expect(screen.queryByText("/Users/teacher/Materials/Chemistry")).not.toBeInTheDocument();
  });

  it("replaces material folders while a material set is selected and keeps all-selection additions additive", async () => {
    const biologyImage = {
      ...sampleImage,
      id: "C:\\Materials\\Biology\\cell.jpg",
      fileName: "cell.jpg",
      filePath: "C:\\Materials\\Biology\\cell.jpg",
      parentPath: "C:\\Materials\\Biology",
      parentFolderName: "Biology"
    };
    const chemistryImage = {
      ...secondSampleImage,
      id: "C:\\Materials\\Chemistry\\molecule.png",
      fileName: "molecule.png",
      filePath: "C:\\Materials\\Chemistry\\molecule.png",
      parentPath: "C:\\Materials\\Chemistry",
      parentFolderName: "Chemistry"
    };
    const biologyDocument = {
      ...samplePdfDocument,
      id: "C:\\Materials\\Biology\\photosynthesis.pdf",
      filePath: "C:\\Materials\\Biology\\photosynthesis.pdf",
      parentPath: "C:\\Materials\\Biology",
      parentFolderName: "Biology"
    };
    const chemistryDocument = {
      ...sampleDocxDocument,
      id: "C:\\Materials\\Chemistry\\stoichiometry.docx",
      fileName: "stoichiometry.docx",
      filePath: "C:\\Materials\\Chemistry\\stoichiometry.docx",
      parentPath: "C:\\Materials\\Chemistry",
      parentFolderName: "Chemistry"
    };
    tauriCoreMock.invoke.mockImplementation((command: string, args?: { folderPath?: string }) => {
      if (command === "select_image_folder") {
        const selectCount = tauriCoreMock.invoke.mock.calls.filter(([calledCommand]) => calledCommand === command).length;
        return Promise.resolve(selectCount === 1 ? "C:\\Materials\\Biology" : "C:\\Materials\\Chemistry");
      }

      if (command === "scan_image_folder") {
        return Promise.resolve(args?.folderPath === "C:\\Materials\\Biology" ? [biologyImage] : [chemistryImage]);
      }

      if (command === "scan_document_folder") {
        return Promise.resolve(args?.folderPath === "C:\\Materials\\Biology" ? [biologyDocument] : [chemistryDocument]);
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "教材セット追加" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "教材セット名" }), { target: { value: "理科" } });
    fireEvent.change(screen.getByRole("textbox", { name: "教材セットAGENT指示" }), {
      target: { value: "中学生向けに説明する。" }
    });
    fireEvent.click(screen.getByRole("button", { name: "教材セット保存" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "教材セット名" })).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "教材フォルダ" }));
    expect(await screen.findByRole("button", { name: "画像候補: cell.jpg" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });
    expect(await screen.findByRole("button", { name: "文書候補: photosynthesis.pdf" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "教材フォルダ" }));

    expect(await screen.findByRole("button", { name: "文書候補: stoichiometry.docx" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "文書候補: photosynthesis.pdf" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "images" } });
    expect(await screen.findByRole("button", { name: "画像候補: molecule.png" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "画像候補: cell.jpg" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "教材セット編集" }));
    const materialSetEditor = (await screen.findByRole("textbox", { name: "教材セットAGENT指示" })).closest(
      ".materialSetEditor"
    );
    if (!(materialSetEditor instanceof HTMLElement)) {
      throw new Error("Material set editor was not found");
    }
    expect(within(materialSetEditor).getByText("Chemistry")).toBeInTheDocument();
    expect(screen.queryByText("Biology ほか1件")).not.toBeInTheDocument();
    expect(screen.queryByText("C:\\Materials\\Chemistry")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("中学生向けに説明する。")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "教材セット" }), { target: { value: "__all__" } });
    expect(await screen.findByRole("button", { name: "画像候補: cell.jpg" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "画像候補: molecule.png" })).toBeInTheDocument();
  });

  it("moves the selected document result with ArrowDown and ArrowUp", async () => {
    window.localStorage.setItem(
      "sebastian.documentFolders.v0",
      JSON.stringify([{ id: "C:\\Docs", path: "C:\\Docs", addedAt: "2026-06-12T00:00:00.000Z" }])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "scan_document_folder") {
        return Promise.resolve([samplePdfDocument, sampleDocxDocument]);
      }

      return Promise.resolve(null);
    });
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });

    const searchPanel = screen.getByRole("region", { name: "候補検索" });
    expect(await within(getPreviewSection()).findByRole("heading", { name: "photosynthesis.pdf" })).toBeInTheDocument();

    fireEvent.keyDown(searchPanel, { key: "ArrowUp" });

    expect(await within(getPreviewSection()).findByRole("heading", { name: "edo-print.docx" })).toBeInTheDocument();

    fireEvent.keyDown(searchPanel, { key: "ArrowDown" });

    expect(await within(getPreviewSection()).findByRole("heading", { name: "photosynthesis.pdf" })).toBeInTheDocument();
  });

  it("shows a short document open error when the OS command fails", async () => {
    window.localStorage.setItem(
      "sebastian.documentFolders.v0",
      JSON.stringify([{ id: "C:\\Docs", path: "C:\\Docs", addedAt: "2026-06-12T00:00:00.000Z" }])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "scan_document_folder") {
        return Promise.resolve([samplePdfDocument]);
      }

      if (command === "open_document_file") {
        return Promise.reject(new Error("open failed"));
      }

      return Promise.resolve(null);
    });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      render(<App />);
      await waitForInitialAppLoad();
      fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });
      expect(await screen.findByRole("button", { name: "文書候補: photosynthesis.pdf" })).toBeInTheDocument();

      fireEvent.click(within(getPreviewSection()).getByRole("button", { name: "プレビューを閉じる" }));
      fireEvent.click(within(getPreviewSection()).getByRole("button", { name: "外部で開く" }));

      expect(await screen.findByText("文書を開けませんでした")).toBeInTheDocument();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("switches display modes with Alt+ArrowRight and wraps at the end", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.keyDown(window, { key: "ArrowRight", altKey: true });

    const agentInput = screen.getByRole("textbox", { name: "AGENT入力" });
    await waitFor(() => expect(agentInput).toHaveFocus());
    expect(screen.getByRole("button", { name: "AGENT" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.keyDown(window, { key: "ArrowRight", altKey: true });

    expect(screen.getByRole("button", { name: "コメント" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "コメント検索" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowRight", altKey: true });

    const searchInput = screen.getByRole("textbox", { name: "候補検索" });
    await waitFor(() => expect(searchInput).toHaveFocus());
    expect(screen.getByRole("button", { name: "ローカル検索" })).toHaveAttribute("aria-pressed", "true");
  });

  it("switches display modes with Alt+ArrowLeft and wraps at the beginning", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });
    expect(screen.getByRole("button", { name: "コメント" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "コメント検索" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });

    const agentInput = screen.getByRole("textbox", { name: "AGENT入力" });
    await waitFor(() => expect(agentInput).toHaveFocus());
    expect(screen.getByRole("button", { name: "AGENT" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });

    const searchInput = screen.getByRole("textbox", { name: "候補検索" });
    await waitFor(() => expect(searchInput).toHaveFocus());
    expect(screen.getByRole("button", { name: "ローカル検索" })).toHaveAttribute("aria-pressed", "true");
  });

  it("switches display modes with Alt+ArrowRight from a focused comment body textarea", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "コメント" }));
    fireEvent.click(screen.getByRole("button", { name: "新規コメント" }));
    const commentBody = screen.getByRole("textbox", { name: "コメント本文" });
    commentBody.focus();
    expect(commentBody).toHaveFocus();

    fireEvent.keyDown(window, { key: "ArrowRight", altKey: true });

    const searchInput = screen.getByRole("textbox", { name: "候補検索" });
    await waitFor(() => expect(searchInput).toHaveFocus());
    expect(screen.getByRole("button", { name: "ローカル検索" })).toHaveAttribute("aria-pressed", "true");
  });

  it("renders AGENT as an input-first workspace without extra header copy controls", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));

    expect(screen.queryByRole("heading", { name: "AGENT" })).not.toBeInTheDocument();
    expect(screen.queryByText("問い立て・調査を手伝います")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "最新回答をコピー" })).not.toBeInTheDocument();

    const agentInput = screen.getByRole("textbox", { name: "AGENT入力" });
    const sendButton = screen.getByRole("button", { name: "送信" });
    const agentAnswer = screen.getByRole("textbox", { name: "AGENT回答" });

    expect(agentInput.compareDocumentPosition(sendButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sendButton.compareDocumentPosition(agentAnswer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the normal AGENT connection as codex and hides the adapter selector", async () => {
    window.localStorage.setItem("sebastian.agent.adapterKind", "mock");
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));

    expect(screen.getByText("AGENT / codex")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "AGENT接続先" })).not.toBeInTheDocument();
    const diagnosticsButton = screen.getByRole("button", { name: "Codex診断" });
    expect(diagnosticsButton).not.toBeDisabled();
  });

  it("keeps SQLite details out of the normal AGENT screen and opens diagnostics on demand", async () => {
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "get_app_diagnostics") {
        return Promise.resolve({
          appVersion: "0.1.7",
          productName: "Sebastian",
          identifier: "jp.local.sebastian",
          appDataDir: "C:\\Users\\teacher\\AppData\\Roaming\\jp.local.sebastian",
          sqliteDatabasePath: "C:\\Users\\teacher\\AppData\\Roaming\\jp.local.sebastian\\sebastian.sqlite",
          sqliteDatabaseExists: true,
          appMetaReadable: true,
          appMetaError: null
        });
      }

      if (command === "open_app_data_dir") {
        return Promise.resolve(null);
      }

      return Promise.resolve([]);
    });

    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));
    expect(screen.queryByRole("group", { name: "データ保存先" })).not.toBeInTheDocument();
    expect(screen.queryByText("sebastian.sqlite")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "アプリ診断" }));
    const diagnosticsGroup = await screen.findByRole("group", { name: "診断情報" });

    await within(diagnosticsGroup).findByText("0.1.7");
    expect(within(diagnosticsGroup).getByText("sebastian.sqlite")).toBeInTheDocument();
    expect(within(diagnosticsGroup).getByText("DBあり")).toBeInTheDocument();

    fireEvent.click(within(diagnosticsGroup).getByRole("button", { name: "フォルダを開く" }));

    await waitFor(() => expect(tauriCoreMock.invoke).toHaveBeenCalledWith("open_app_data_dir"));
  });

  it("shows a short app data folder error when the Tauri command fails", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      tauriCoreMock.invoke.mockImplementation((command: string) => {
        if (command === "open_app_data_dir") {
          return Promise.reject(new Error("denied"));
        }

        return Promise.resolve([]);
      });

      render(<App />);
      await waitForInitialAppLoad();

      fireEvent.click(screen.getByRole("button", { name: "AGENT" }));
      fireEvent.click(screen.getByRole("button", { name: "アプリ診断" }));
      const diagnosticsGroup = await screen.findByRole("group", { name: "診断情報" });
      fireEvent.click(within(diagnosticsGroup).getByRole("button", { name: "フォルダを開く" }));

      expect(await within(diagnosticsGroup).findByText("データ保存先を開けませんでした")).toBeInTheDocument();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("keeps the material set selector and instruction editor available in AGENT mode", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "教材セット追加" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "教材セット名" }), { target: { value: "生物基礎" } });
    fireEvent.change(screen.getByRole("textbox", { name: "教材セットAGENT指示" }), {
      target: { value: "用語は生物基礎範囲に抑える。" }
    });
    fireEvent.click(screen.getByRole("button", { name: "教材セット保存" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "教材セット名" })).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));

    expect(screen.getByRole("combobox", { name: "教材セット" })).toHaveDisplayValue("生物基礎");
    fireEvent.click(screen.getByRole("button", { name: "教材セット編集" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "教材セットAGENT指示" }), {
      target: { value: "実験手順と考察を重視する。" }
    });
    fireEvent.click(screen.getByRole("button", { name: "教材セット保存" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "教材セットAGENT指示" })).not.toBeInTheDocument());

    fireEvent.change(screen.getByRole("textbox", { name: "AGENT入力" }), {
      target: { value: "光合成の問いを作って" }
    });
    fireEvent.click(screen.getByRole("button", { name: "送信" }));

    await waitFor(() =>
      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("codex_agent_turn", {
        effort: "high",
        prompt: expect.stringContaining("実験手順と考察を重視する。")
      })
    );
  });

  it("shows and persists the adapter selector only when mock agent mode is enabled", async () => {
    vi.stubEnv("VITE_ENABLE_MOCK_AGENT", "true");
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));

    expect(screen.getByText("AGENT / mock")).toBeInTheDocument();
    const adapterSelect = screen.getByRole("combobox", { name: "AGENT接続先" });
    const diagnosticsButton = screen.getByRole("button", { name: "Codex診断" });
    expect(adapterSelect).toHaveValue("mock");
    expect(diagnosticsButton).toBeDisabled();

    fireEvent.change(adapterSelect, { target: { value: "codex" } });

    expect(screen.getByText("AGENT / codex")).toBeInTheDocument();
    expect(window.localStorage.getItem("sebastian.agent.adapterKind")).toBe("codex");
    expect(diagnosticsButton).not.toBeDisabled();

    fireEvent.change(adapterSelect, { target: { value: "mock" } });

    expect(screen.getByText("AGENT / mock")).toBeInTheDocument();
    expect(window.localStorage.getItem("sebastian.agent.adapterKind")).toBe("mock");
  });

  it("uses the codex adapter selected from the UI and can switch back to mock", async () => {
    vi.stubEnv("VITE_ENABLE_MOCK_AGENT", "true");
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "codex_agent_turn") {
        return Promise.resolve("Codex回答");
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));
    fireEvent.change(screen.getByRole("combobox", { name: "AGENT接続先" }), {
      target: { value: "codex" }
    });
    fireEvent.change(screen.getByRole("textbox", { name: "AGENT入力" }), {
      target: { value: "光合成の問いを作って" }
    });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "AGENT入力" }), { key: "Enter", ctrlKey: true });

    const answerField = await screen.findByRole("textbox", { name: "AGENT回答" });
    await waitFor(() => expect(answerField).toHaveValue("Codex回答"));
    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("codex_agent_turn", {
      effort: "high",
      prompt: expect.stringContaining("光合成の問いを作って")
    });
    const codexCallCount = tauriCoreMock.invoke.mock.calls.filter(([command]) => command === "codex_agent_turn").length;

    fireEvent.change(screen.getByRole("combobox", { name: "AGENT接続先" }), {
      target: { value: "mock" }
    });
    fireEvent.change(screen.getByRole("textbox", { name: "AGENT入力" }), {
      target: { value: "地層の問いを作って" }
    });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "AGENT入力" }), { key: "Enter", ctrlKey: true });

    await waitFor(() => expect((answerField as HTMLTextAreaElement).value).toContain("地層"));
    expect(tauriCoreMock.invoke.mock.calls.filter(([command]) => command === "codex_agent_turn")).toHaveLength(
      codexCallCount
    );
  });

  it("sends recent messages from the same AGENT chat to Codex without mixing other chats", async () => {
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "codex_agent_turn") {
        return Promise.resolve("Codex回答");
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));
    fireEvent.change(screen.getByRole("textbox", { name: "AGENT入力" }), {
      target: { value: "蒸散の説明を作って" }
    });
    fireEvent.click(screen.getByRole("button", { name: "送信" }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "AGENT回答" })).toHaveValue("Codex回答"));

    fireEvent.click(screen.getByRole("button", { name: "新チャット" }));
    fireEvent.change(screen.getByRole("textbox", { name: "チャット名" }), { target: { value: "別チャット" } });
    fireEvent.blur(screen.getByRole("textbox", { name: "チャット名" }));
    fireEvent.change(screen.getByRole("textbox", { name: "AGENT入力" }), {
      target: { value: "別チャットの内容" }
    });
    fireEvent.click(screen.getByRole("button", { name: "送信" }));
    await waitFor(() => expect(tauriCoreMock.invoke.mock.calls.filter(([command]) => command === "codex_agent_turn")).toHaveLength(2));

    fireEvent.click(screen.getByRole("button", { name: "AGENTチャット" }));
    fireEvent.click(screen.getByRole("option", { name: "最初のチャット" }));
    fireEvent.change(screen.getByRole("textbox", { name: "AGENT入力" }), {
      target: { value: "さっきの説明を短くして" }
    });
    fireEvent.click(screen.getByRole("button", { name: "送信" }));

    await waitFor(() => expect(tauriCoreMock.invoke.mock.calls.filter(([command]) => command === "codex_agent_turn")).toHaveLength(3));
    const codexCalls = tauriCoreMock.invoke.mock.calls.filter(([command]) => command === "codex_agent_turn");
    const latestCodexCall = codexCalls[codexCalls.length - 1];
    expect(latestCodexCall?.[1]).toEqual({
      effort: "high",
      prompt: expect.stringContaining("## 同じチャット内の会話履歴")
    });
    expect(latestCodexCall?.[1]?.prompt).toContain("蒸散の説明を作って");
    expect(latestCodexCall?.[1]?.prompt).not.toContain("別チャットの内容");
  });

  it("runs Codex diagnostics when the codex adapter is selected", async () => {
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "codex_agent_diagnostics") {
        return Promise.resolve("Codex接続の準備ができています。\n使用中: C:\\Users\\teacher\\AppData\\Roaming\\npm\\codex.cmd");
      }

      return Promise.resolve(null);
    });
    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));

    expect(screen.getByRole("button", { name: "Codex診断" })).not.toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Codex診断" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Codex接続の準備ができています。 使用中: C:\\Users\\teacher\\AppData\\Roaming\\npm\\codex.cmd"
      )
    );
    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("codex_agent_diagnostics");
  });

  it("shows the Codex connection guidance returned from the AGENT adapter", async () => {
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "codex_agent_turn") {
        return Promise.reject(
          "Codex App Serverに接続できませんでした。\ncodex CLIがインストール済みか、ログイン済みかを確認してください。\n診断ボタンで検出状況を確認できます。"
        );
      }

      return Promise.resolve(null);
    });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      render(<App />);
      await waitForInitialAppLoad();
      fireEvent.click(screen.getByRole("button", { name: "AGENT" }));
      fireEvent.change(screen.getByRole("textbox", { name: "AGENT入力" }), {
        target: { value: "光合成の問いを作って" }
      });
      fireEvent.click(screen.getByRole("button", { name: "送信" }));

      expect(await screen.findByText(/codex CLIがインストール済みか/)).toBeInTheDocument();
      expect(screen.getByText(/診断ボタンで検出状況を確認できます/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "送信" })).not.toBeDisabled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("passes the selected reasoning effort to Codex as the app-server effort value", async () => {
    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));

    const effortSelect = screen.getByRole("combobox", { name: "推論強度" });
    expect(effortSelect).toHaveValue("high");

    fireEvent.change(effortSelect, { target: { value: "mid" } });
    expect(window.localStorage.getItem("sebastian.agent.reasoningEffort")).toBe("mid");

    fireEvent.change(screen.getByRole("textbox", { name: "AGENT入力" }), {
      target: { value: "光合成の問いを作って" }
    });
    fireEvent.click(screen.getByRole("button", { name: "送信" }));

    await waitFor(() =>
      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("codex_agent_turn", {
        effort: "medium",
        prompt: expect.stringContaining("光合成の問いを作って")
      })
    );
  });

  it("shows AGENT thinking UI, blocks repeated Ctrl+Enter sends, and returns after response", async () => {
    let finishAgentResponse: (response: string) => void = () => undefined;
    const pendingAgentResponse = new Promise<string>((resolve) => {
      finishAgentResponse = resolve;
    });
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "codex_agent_turn") {
        return pendingAgentResponse;
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));

    const agentInput = screen.getByRole("textbox", { name: "AGENT入力" });
    fireEvent.change(agentInput, { target: { value: "光合成の問いを作って" } });
    fireEvent.keyDown(agentInput, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(agentInput, { key: "Enter", ctrlKey: true });

    expect(screen.getByRole("button", { name: "考え中…" })).toBeDisabled();
    expect(screen.getByText("Codexが応答を生成しています…")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "AGENT回答" })).toHaveAttribute(
      "placeholder",
      "Codexが応答を生成しています…"
    );
    expect(tauriCoreMock.invoke.mock.calls.filter(([command]) => command === "codex_agent_turn")).toHaveLength(1);

    finishAgentResponse("Codex回答");

    await waitFor(() => expect(screen.getByRole("textbox", { name: "AGENT回答" })).toHaveValue("Codex回答"));
    expect(agentInput).toHaveValue("光合成の問いを作って");
    expect(screen.getByRole("button", { name: "送信" })).not.toBeDisabled();
  });

  it("returns AGENT send UI to normal after a Codex response error", async () => {
    let failAgentResponse: (error: Error) => void = () => undefined;
    const pendingAgentResponse = new Promise<string>((_, reject) => {
      failAgentResponse = reject;
    });
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "codex_agent_turn") {
        return pendingAgentResponse;
      }

      return Promise.resolve(null);
    });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      render(<App />);
      await waitForInitialAppLoad();
      fireEvent.click(screen.getByRole("button", { name: "AGENT" }));

      fireEvent.change(screen.getByRole("textbox", { name: "AGENT入力" }), {
        target: { value: "地層の問いを作って" }
      });
      fireEvent.click(screen.getByRole("button", { name: "送信" }));

      expect(screen.getByRole("button", { name: "考え中…" })).toBeDisabled();

      failAgentResponse(new Error("connection failed"));

      expect(await screen.findByText(/Codex App Serverに接続できませんでした/)).toBeInTheDocument();
      expect(screen.getByText(/codex CLIがインストール済みか/)).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "AGENT入力" })).toHaveValue("地層の問いを作って");
      expect(screen.getByRole("button", { name: "送信" })).not.toBeDisabled();
      expect(tauriCoreMock.invoke.mock.calls.filter(([command]) => command === "codex_agent_turn")).toHaveLength(1);
    } finally {
      consoleError.mockRestore();
    }
  });

  it("creates a new AGENT chat from the chat dropdown and names it inline", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));
    fireEvent.click(screen.getByRole("button", { name: "新チャット" }));

    const nameInput = screen.getByRole("textbox", { name: "チャット名" });
    expect(nameInput).toHaveFocus();

    fireEvent.change(nameInput, { target: { value: "生物 遺伝子発現" } });
    fireEvent.keyDown(nameInput, { key: "Enter" });

    expect(screen.getByRole("button", { name: "AGENTチャット" })).toHaveTextContent("生物 遺伝子発現");
    expect(within(openAgentChatMenu()).getByRole("option", { name: "生物 遺伝子発現" })).toBeInTheDocument();
  });

  it("keeps editable answers separated by AGENT chat", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));
    fireEvent.change(screen.getByRole("textbox", { name: "AGENT回答" }), { target: { value: "生物の回答" } });

    fireEvent.click(screen.getByRole("button", { name: "新チャット" }));
    const nameInput = screen.getByRole("textbox", { name: "チャット名" });
    fireEvent.change(nameInput, { target: { value: "化学 酸化還元" } });
    fireEvent.keyDown(nameInput, { key: "Enter" });
    fireEvent.change(screen.getByRole("textbox", { name: "AGENT回答" }), { target: { value: "化学の回答" } });

    fireEvent.click(within(openAgentChatMenu()).getByRole("option", { name: "最初のチャット" }));

    expect(screen.getByRole("textbox", { name: "AGENT回答" })).toHaveValue("生物の回答");
  });

  it("separates AGENT chats by material set", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "教材セット追加" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "教材セット名" }), { target: { value: "生物基礎" } });
    fireEvent.click(screen.getByRole("button", { name: "教材セット保存" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "教材セット名" })).not.toBeInTheDocument());
    const bioSetId = (screen.getByRole("combobox", { name: "教材セット" }) as HTMLSelectElement).value;

    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));
    fireEvent.click(screen.getByRole("button", { name: "新チャット" }));
    fireEvent.change(screen.getByRole("textbox", { name: "チャット名" }), { target: { value: "生物専用チャット" } });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "チャット名" }), { key: "Enter" });
    expect(screen.getByRole("button", { name: "AGENTチャット" })).toHaveTextContent("生物専用チャット");

    fireEvent.change(screen.getByRole("combobox", { name: "教材セット" }), { target: { value: "__all__" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "AGENTチャット" })).toHaveTextContent("最初のチャット"));
    expect(within(openAgentChatMenu()).queryByRole("option", { name: "生物専用チャット" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "教材セット" }), { target: { value: bioSetId } });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "AGENTチャット" })).toHaveTextContent("生物専用チャット")
    );
  });

  it("renames and deletes an AGENT chat from the chat dropdown after confirmation", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<App />);
    await waitForInitialAppLoad();

    try {
      fireEvent.click(screen.getByRole("button", { name: "AGENT" }));
      fireEvent.click(screen.getByRole("button", { name: "新チャット" }));
      fireEvent.change(screen.getByRole("textbox", { name: "チャット名" }), { target: { value: "仮チャット" } });
      fireEvent.keyDown(screen.getByRole("textbox", { name: "チャット名" }), { key: "Enter" });

      fireEvent.click(screen.getByRole("button", { name: "チャット名を変更" }));
      fireEvent.change(screen.getByRole("textbox", { name: "チャット名" }), { target: { value: "地学 地層" } });
      fireEvent.keyDown(screen.getByRole("textbox", { name: "チャット名" }), { key: "Enter" });

      expect(within(openAgentChatMenu()).getByRole("option", { name: "地学 地層" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "チャットを削除: 地学 地層" }));

      expect(confirmSpy).toHaveBeenCalledWith("このチャットを削除します。会話ログは復元できません。");
      expect(within(openAgentChatMenu()).queryByRole("option", { name: "地学 地層" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "AGENTチャット" })).toHaveTextContent("最初のチャット");
    } finally {
      confirmSpy.mockRestore();
    }
  });

  it("sends an AGENT prompt with Ctrl+Enter and places the mock response in an editable answer field", async () => {
    vi.stubEnv("VITE_ENABLE_MOCK_AGENT", "true");
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));
    const agentInput = screen.getByRole("textbox", { name: "AGENT入力" });
    fireEvent.change(agentInput, { target: { value: "光合成の問いを作って" } });
    fireEvent.keyDown(agentInput, { key: "Enter", ctrlKey: true });

    const answerField = await screen.findByRole("textbox", { name: "AGENT回答" });
    await waitFor(() => expect((answerField as HTMLTextAreaElement).value).toContain("問い候補:"));
    expect((answerField as HTMLTextAreaElement).value).toContain("光合成");
    expect(agentInput).toHaveValue("光合成の問いを作って");

    fireEvent.change(answerField, { target: { value: "編集済みの問い候補" } });

    expect(answerField).toHaveValue("編集済みの問い候補");
  });

  it("keeps normal selected-text copy available in the editable AGENT answer field", async () => {
    vi.stubEnv("VITE_ENABLE_MOCK_AGENT", "true");
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));
    const agentInput = screen.getByRole("textbox", { name: "AGENT入力" });
    fireEvent.change(agentInput, { target: { value: "地層の問いを作って" } });
    fireEvent.keyDown(agentInput, { key: "Enter", ctrlKey: true });
    const answerField = await screen.findByRole("textbox", { name: "AGENT回答" });
    await waitFor(() => expect((answerField as HTMLTextAreaElement).value).toContain("地層"));
    const answerTextArea = answerField as HTMLTextAreaElement;

    answerTextArea.focus();
    answerTextArea.setSelectionRange(0, 4);
    fireEvent.keyDown(answerTextArea, { key: "c", ctrlKey: true });

    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });

  it("shows the part edit form only after choosing edit", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    await switchSearchTargetToParts();
    fireEvent.click(screen.getByRole("button", { name: "編集" }));

    expect(screen.getByRole("textbox", { name: "タイトル" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "カテゴリ" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "タグ" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "本文" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "保存" })).toHaveClass("iconOnlyButton");
    expect(screen.getByRole("button", { name: "削除" })).toHaveClass("iconOnlyButton");
    expect(screen.getByRole("button", { name: "閉じる" })).toHaveClass("iconOnlyButton");
  });

  it("creates consecutive parts without overwriting the selected part", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    await switchSearchTargetToParts();
    const initialParts = JSON.parse(window.localStorage.getItem("sebastian.parts.v0") ?? "[]") as Array<{
      id: string;
      title: string;
      body: string;
    }>;

    const partAddButton = screen.getByRole("button", { name: "パーツ追加" });
    expect(partAddButton).toHaveAttribute("title", "パーツ追加");
    expect(partAddButton).toHaveClass("iconOnlyButton");
    expect(partAddButton).not.toHaveTextContent("パーツ追加");

    fireEvent.click(partAddButton);
    expect(screen.getByRole("textbox", { name: "タイトル" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "本文" })).toHaveValue("");
    expect(screen.getByRole("button", { name: "削除" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "タイトル" }), { target: { value: "一件目の追加パーツ" } });
    fireEvent.change(screen.getByRole("textbox", { name: "本文" }), { target: { value: "一件目の本文" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await screen.findByRole("button", { name: "候補: 一件目の追加パーツ" });

    fireEvent.click(screen.getByRole("button", { name: "パーツ追加" }));
    expect(screen.getByRole("textbox", { name: "タイトル" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "本文" })).toHaveValue("");
    fireEvent.change(screen.getByRole("textbox", { name: "タイトル" }), { target: { value: "二件目の追加パーツ" } });
    fireEvent.change(screen.getByRole("textbox", { name: "本文" }), { target: { value: "二件目の本文" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await screen.findByRole("button", { name: "候補: 二件目の追加パーツ" });

    const storedParts = JSON.parse(window.localStorage.getItem("sebastian.parts.v0") ?? "[]") as Array<{
      id: string;
      title: string;
      category: string;
      tags: string[];
      body: string;
    }>;
    expect(storedParts).toHaveLength(initialParts.length + 2);
    expect(storedParts).toEqual(expect.arrayContaining(initialParts.map((part) => expect.objectContaining(part))));
    expect(storedParts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: "一件目の追加パーツ", category: "", tags: [], body: "一件目の本文" }),
        expect.objectContaining({ title: "二件目の追加パーツ", category: "", tags: [], body: "二件目の本文" })
      ])
    );
  });

  it("links multiple newly created parts to the selected material set", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "教材セット追加" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "教材セット名" }), { target: { value: "地理セット" } });
    fireEvent.click(screen.getByRole("button", { name: "教材セット保存" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "教材セット名" })).not.toBeInTheDocument());
    const materialSetId = (screen.getByRole("combobox", { name: "教材セット" }) as HTMLSelectElement).value;

    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "parts" } });
    await screen.findByText("候補はありません。検索語を短くするか、教材セットを切り替えるか、新規作成してください。");
    fireEvent.click(screen.getByRole("button", { name: "パーツ追加" }));
    fireEvent.change(screen.getByRole("textbox", { name: "タイトル" }), { target: { value: "地形の問い" } });
    fireEvent.change(screen.getByRole("textbox", { name: "本文" }), { target: { value: "地形図から特徴を読み取る。" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await screen.findByRole("button", { name: "候補: 地形の問い" });

    fireEvent.click(screen.getByRole("button", { name: "パーツ追加" }));
    fireEvent.change(screen.getByRole("textbox", { name: "タイトル" }), { target: { value: "気候の問い" } });
    fireEvent.change(screen.getByRole("textbox", { name: "本文" }), { target: { value: "雨温図から地域差を説明する。" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByRole("button", { name: "候補: 気候の問い" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "候補: 地形の問い" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "候補: 導入の問い" })).not.toBeInTheDocument();

    const materialSetPartLinks = JSON.parse(window.localStorage.getItem("sebastian.materialSetParts.v0") ?? "[]") as Array<{
      materialSetId: string;
      partId: string;
    }>;
    expect(materialSetPartLinks.filter((link) => link.materialSetId === materialSetId)).toHaveLength(2);
  });

  it("creates, displays, copies, renames, opens, and deletes a Word part from the result row", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const createdFilePath = "C:\\Users\\teacher\\AppData\\Roaming\\Sebastian\\office-parts\\word-part-1.docx";
    tauriCoreMock.invoke.mockImplementation((command: string, args?: { partId?: string; filePath?: string }) => {
      if (command === "create_office_part_file") {
        return Promise.resolve(createdFilePath);
      }

      if (command === "open_office_part_file") {
        return Promise.resolve(null);
      }

      if (command === "delete_office_part_file") {
        return Promise.resolve(null);
      }

      if (command === "copy_office_part_content") {
        return Promise.resolve(null);
      }

      if (command === "extract_office_part_text") {
        return Promise.resolve("Word本文プレビュー\n表の文字");
      }

      if (command === "scan_image_folder" || command === "scan_document_folder") {
        return Promise.resolve([]);
      }

      return Promise.resolve(null);
    });

    try {
      render(<App />);
      await waitForInitialAppLoad();

      fireEvent.click(screen.getByRole("button", { name: "教材セット追加" }));
      fireEvent.change(await screen.findByRole("textbox", { name: "教材セット名" }), { target: { value: "Word教材" } });
      fireEvent.click(screen.getByRole("button", { name: "教材セット保存" }));
      await waitFor(() => expect(screen.queryByRole("textbox", { name: "教材セット名" })).not.toBeInTheDocument());
      const materialSetId = (screen.getByRole("combobox", { name: "教材セット" }) as HTMLSelectElement).value;

      fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "parts" } });
      const addWordPartButton = await screen.findByRole("button", { name: "Wordパーツ追加" });
      expect(addWordPartButton).toHaveClass("iconOnlyButton");
      expect(addWordPartButton).toHaveAttribute("title", "Wordパーツ追加");
      fireEvent.click(addWordPartButton);

      expect(await screen.findByRole("button", { name: "候補: 新しいWordパーツ" })).toBeInTheDocument();
      expect(screen.getByText("Word")).toHaveClass("partKindBadge");
      expect(screen.queryByText("Wordパーツ")).not.toBeInTheDocument();
      await waitFor(() => expect(getPreviewSection()).toHaveTextContent("Word本文プレビュー"));
      expect(getPreviewSection()).toHaveTextContent("表の文字");
      expect(within(getPreviewSection()).queryByRole("button", { name: "内容をコピー" })).not.toBeInTheDocument();
      expect(within(getPreviewSection()).queryByRole("button", { name: "開いて編集" })).not.toBeInTheDocument();
      expect(within(getPreviewSection()).queryByRole("button", { name: "本文をコピー" })).not.toBeInTheDocument();
      expect(within(getPreviewSection()).queryByRole("button", { name: "編集" })).not.toBeInTheDocument();
      expect(within(getPreviewSection()).queryByRole("button", { name: "お気に入りに追加" })).not.toBeInTheDocument();
      expect(within(getPreviewSection()).queryByText("Wordで開いて編集できます")).not.toBeInTheDocument();
      expect(within(getPreviewSection()).queryByText("内容コピーはWord自動コピーを試し、失敗時は手動コピー案内を表示します")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "コピーしました" })).not.toBeInTheDocument();

      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("create_office_part_file", {
        partId: expect.stringMatching(/^part-/)
      });
      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("open_office_part_file", { filePath: createdFilePath });
      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("extract_office_part_text", { filePath: createdFilePath });

      const storedParts = JSON.parse(window.localStorage.getItem("sebastian.parts.v0") ?? "[]") as Array<{
        id: string;
        title: string;
        kind: string;
        body: string;
        filePath: string;
      }>;
      const wordPart = storedParts.find((part) => part.kind === "docx");
      expect(wordPart).toEqual(
        expect.objectContaining({
          title: "新しいWordパーツ",
          kind: "docx",
          body: "",
          filePath: createdFilePath
        })
      );

      const materialSetPartLinks = JSON.parse(window.localStorage.getItem("sebastian.materialSetParts.v0") ?? "[]") as Array<{
        materialSetId: string;
        partId: string;
      }>;
      expect(materialSetPartLinks).toEqual(
        expect.arrayContaining([expect.objectContaining({ materialSetId, partId: wordPart?.id })])
      );

      fireEvent.click(screen.getByRole("button", { name: "内容をコピー: 新しいWordパーツ" }));
      await waitFor(() =>
        expect(tauriCoreMock.invoke).toHaveBeenCalledWith("copy_office_part_content", { filePath: createdFilePath })
      );
      expect(screen.getByRole("button", { name: "コピーしました" })).toBeInTheDocument();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "リネーム" }));
      expect(screen.getByRole("textbox", { name: "タイトル" })).toHaveValue("新しいWordパーツ");
      expect(screen.queryByRole("textbox", { name: "本文" })).not.toBeInTheDocument();
      fireEvent.change(screen.getByRole("textbox", { name: "タイトル" }), { target: { value: "図表入りプリント" } });
      fireEvent.click(screen.getByRole("button", { name: "保存" }));
      expect(await screen.findByRole("button", { name: "候補: 図表入りプリント" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Wordファイルを編集" }));
      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("open_office_part_file", { filePath: createdFilePath });

      fireEvent.click(screen.getByRole("button", { name: "リネーム" }));
      fireEvent.click(screen.getByRole("button", { name: "削除" }));
      await waitFor(() => expect(screen.queryByRole("button", { name: "候補: 図表入りプリント" })).not.toBeInTheDocument());
      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("delete_office_part_file", { filePath: createdFilePath });
    } finally {
      consoleError.mockRestore();
    }
  });

  it("removes a Word part from the list when deleting its file fails", async () => {
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const filePath = "C:\\Users\\teacher\\AppData\\Roaming\\Sebastian\\office-parts\\locked-word-part.docx";
    window.localStorage.setItem(
      "sebastian.parts.v0",
      JSON.stringify([
        {
          id: "locked-word-part",
          kind: "docx",
          title: "削除するWordパーツ",
          category: "",
          tags: [],
          body: "",
          filePath,
          createdAt: "2026-06-25T00:00:00.000Z",
          updatedAt: "2026-06-25T00:00:00.000Z"
        }
      ])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "delete_office_part_file") {
        return Promise.reject(new Error("file is locked"));
      }

      if (command === "extract_office_part_text") {
        return Promise.resolve("Word本文");
      }

      if (command === "scan_image_folder" || command === "scan_document_folder") {
        return Promise.resolve([]);
      }

      return Promise.resolve(null);
    });

    try {
      render(<App />);
      await waitForInitialAppLoad();
      fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "parts" } });
      fireEvent.click(await screen.findByRole("button", { name: "候補: 削除するWordパーツ" }));
      fireEvent.click(screen.getByRole("button", { name: "リネーム" }));
      fireEvent.click(screen.getByRole("button", { name: "削除" }));

      await waitFor(() => expect(screen.queryByRole("button", { name: "候補: 削除するWordパーツ" })).not.toBeInTheDocument());
      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("delete_office_part_file", { filePath });
      expect(JSON.parse(window.localStorage.getItem("sebastian.parts.v0") ?? "[]")).toEqual([]);
      expect(await screen.findByRole("status")).toHaveTextContent("Wordファイルは削除できませんでした");
      expect(consoleWarn).toHaveBeenCalledWith("Failed to delete Word part file.", expect.any(Error));
    } finally {
      consoleWarn.mockRestore();
      consoleError.mockRestore();
    }
  });

  it("copies a Word part through Word COM from the result row with check feedback and no bubble", async () => {
    const filePath = "C:\\Users\\teacher\\AppData\\Roaming\\Sebastian\\office-parts\\word-part-copy.docx";
    window.localStorage.setItem(
      "sebastian.parts.v0",
      JSON.stringify([
        {
          id: "word-part-copy",
          kind: "docx",
          title: "コピーできるWordパーツ",
          category: "",
          tags: [],
          body: "",
          filePath,
          createdAt: "2026-06-25T00:00:00.000Z",
          updatedAt: "2026-06-25T00:00:00.000Z"
        }
      ])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "copy_office_part_content") {
        return Promise.resolve(null);
      }

      if (command === "extract_office_part_text") {
        return Promise.resolve("コピー対象の本文");
      }

      if (command === "open_office_part_file") {
        return Promise.reject(new Error("open should not be called"));
      }

      if (command === "scan_image_folder" || command === "scan_document_folder") {
        return Promise.resolve([]);
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "parts" } });
    const copyButton = await screen.findByRole("button", { name: "内容をコピー: コピーできるWordパーツ" });
    expect(copyButton).toHaveAttribute("title", "内容をコピー: コピーできるWordパーツ");

    vi.useFakeTimers();
    try {
      await act(async () => {
        fireEvent.click(copyButton);
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("copy_office_part_content", { filePath });
      expect(tauriCoreMock.invoke).not.toHaveBeenCalledWith("open_office_part_file", { filePath });
      expect(screen.getByRole("button", { name: "コピーしました" })).toBeInTheDocument();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      await act(async () => {
        vi.advanceTimersByTime(1000);
      });

      expect(screen.getByRole("button", { name: "内容をコピー: コピーできるWordパーツ" })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens a Word part and shows manual copy guidance when Word COM copy fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const filePath = "C:\\Users\\teacher\\AppData\\Roaming\\Sebastian\\office-parts\\word-part-fallback.docx";
    window.localStorage.setItem(
      "sebastian.parts.v0",
      JSON.stringify([
        {
          id: "word-part-fallback",
          kind: "docx",
          title: "手動コピーするWordパーツ",
          category: "",
          tags: [],
          body: "",
          filePath,
          createdAt: "2026-06-25T00:00:00.000Z",
          updatedAt: "2026-06-25T00:00:00.000Z"
        }
      ])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "copy_office_part_content") {
        return Promise.reject(new Error("Word COM failed"));
      }

      if (command === "extract_office_part_text") {
        return Promise.resolve("手動コピー対象の本文");
      }

      if (command === "open_office_part_file") {
        return Promise.resolve(null);
      }

      if (command === "scan_image_folder" || command === "scan_document_folder") {
        return Promise.resolve([]);
      }

      return Promise.resolve(null);
    });

    try {
      render(<App />);
      await waitForInitialAppLoad();
      fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "parts" } });

      await act(async () => {
        fireEvent.click(await screen.findByRole("button", { name: "内容をコピー: 手動コピーするWordパーツ" }));
        await Promise.resolve();
      });

      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("copy_office_part_content", { filePath });
      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("open_office_part_file", { filePath });
      expect(screen.queryByRole("button", { name: "コピーしました" })).not.toBeInTheDocument();
      const bubble = screen.getByRole("status");
      expect(bubble).toHaveTextContent("自動コピーできませんでした。開いたアプリで Ctrl+A → Ctrl+C してください");
      expect(bubble).toHaveClass("statusBubble", "warning");
    } finally {
      consoleError.mockRestore();
    }
  });

  it("shows a temporary bubble when opening a Word part fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const filePath = "C:\\Users\\teacher\\AppData\\Roaming\\Sebastian\\office-parts\\word-part-fail.docx";
    window.localStorage.setItem(
      "sebastian.parts.v0",
      JSON.stringify([
        {
          id: "word-part-fail",
          kind: "docx",
          title: "失敗するWordパーツ",
          category: "",
          tags: [],
          body: "",
          filePath,
          createdAt: "2026-06-25T00:00:00.000Z",
          updatedAt: "2026-06-25T00:00:00.000Z"
        }
      ])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "open_office_part_file") {
        return Promise.reject(new Error("open failed"));
      }

      if (command === "extract_office_part_text") {
        return Promise.resolve("");
      }

      if (command === "scan_image_folder" || command === "scan_document_folder") {
        return Promise.resolve([]);
      }

      return Promise.resolve(null);
    });

    try {
      render(<App />);
      await waitForInitialAppLoad();
      fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "parts" } });
      const openButton = await screen.findByRole("button", { name: "Wordファイルを編集" });

      vi.useFakeTimers();
      try {
        await act(async () => {
          fireEvent.click(openButton);
          await Promise.resolve();
        });

        const bubble = screen.getByRole("status");
        expect(bubble).toHaveTextContent("Wordパーツを開けませんでした");
        expect(bubble).toHaveClass("statusBubble", "error");

        await act(async () => {
          vi.advanceTimersByTime(1800);
        });

        expect(screen.queryByRole("status")).not.toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    } finally {
      consoleError.mockRestore();
    }
  });

  it("does not show a bubble when opening a Word part succeeds", async () => {
    const filePath = "C:\\Users\\teacher\\AppData\\Roaming\\Sebastian\\office-parts\\word-part-ok.docx";
    window.localStorage.setItem(
      "sebastian.parts.v0",
      JSON.stringify([
        {
          id: "word-part-ok",
          kind: "docx",
          title: "開けるWordパーツ",
          category: "",
          tags: [],
          body: "",
          filePath,
          createdAt: "2026-06-25T00:00:00.000Z",
          updatedAt: "2026-06-25T00:00:00.000Z"
        }
      ])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "open_office_part_file") {
        return Promise.resolve(null);
      }

      if (command === "extract_office_part_text") {
        return Promise.resolve("開ける本文");
      }

      if (command === "scan_image_folder" || command === "scan_document_folder") {
        return Promise.resolve([]);
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "parts" } });

    fireEvent.click(await screen.findByRole("button", { name: "Wordファイルを編集" }));

    await waitFor(() =>
      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("open_office_part_file", { filePath })
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "コピーしました" })).not.toBeInTheDocument();
  });

  it("records usage history when copying the selected part body without changing updatedAt", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    await switchSearchTargetToParts();
    const preview = getPreviewSection();
    const previewCopyButton = within(preview).getByRole("button", { name: "本文をコピー" });
    const previewEditButton = within(preview).getByRole("button", { name: "編集" });
    expect(previewCopyButton).toHaveClass("iconOnlyButton");
    expect(previewCopyButton).not.toHaveTextContent("本文をコピー");
    expect(previewEditButton).toHaveClass("iconOnlyButton");
    expect(previewEditButton).not.toHaveTextContent("編集");
    expect(
      within(preview).getByText("この単元で扱う出来事は、当時の人々の生活にどのような変化をもたらしたのだろうか。")
    ).not.toHaveClass("docxBodyPreview");
    fireEvent.click(previewCopyButton);

    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        "この単元で扱う出来事は、当時の人々の生活にどのような変化をもたらしたのだろうか。"
      )
    );
    expect(within(preview).getByRole("button", { name: "コピーしました" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    const storedParts = JSON.parse(window.localStorage.getItem("sebastian.parts.v0") ?? "[]");
    expect(storedParts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "sample-question-intro",
          lastUsedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
          useCount: 1,
          updatedAt: "2026-06-11T00:00:00.000Z"
        })
      ])
    );
  });

  it("copies a part body directly from the result list without selecting that part", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    await switchSearchTargetToParts();
    expect(within(getPreviewSection()).getByRole("heading", { name: "導入の問い" })).toBeInTheDocument();

    const copyButton = screen.getByRole("button", { name: "本文をコピー: 解答例の書き出し" });
    const selectButton = screen.getByRole("button", { name: "候補: 解答例の書き出し" });
    expect(selectButton).not.toContainElement(copyButton);
    expect(copyButton.closest(".resultRow")).toBe(selectButton.closest(".resultRow"));

    fireEvent.click(copyButton);

    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        "解答例: まず資料から読み取れる事実を示し、そのうえで理由を説明する。"
      )
    );
    expect(screen.getByRole("button", { name: "コピーしました" })).toBeInTheDocument();
    expect(within(getPreviewSection()).getByRole("heading", { name: "導入の問い" })).toBeInTheDocument();

    const storedParts = JSON.parse(window.localStorage.getItem("sebastian.parts.v0") ?? "[]");
    expect(storedParts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "sample-answer-example",
          lastUsedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
          useCount: 1,
          updatedAt: "2026-06-11T00:01:00.000Z"
        })
      ])
    );
  });

  it("uses a left chevron for the collapsed preview open button", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    const closePreviewButton = screen.getByRole("button", { name: "プレビューを閉じる" });
    fireEvent.click(closePreviewButton);

    const openPreviewButton = screen.getByRole("button", { name: "プレビューを開く" });
    expect(openPreviewButton).toHaveAttribute("aria-expanded", "false");
    expect(openPreviewButton.querySelector(".lucide-chevron-left")).not.toBeNull();
    expect(openPreviewButton.querySelector(".lucide-chevron-right")).toBeNull();
  });

  it("toggles the selected part as favorite from the preview", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    await switchSearchTargetToParts();
    fireEvent.click(screen.getByRole("button", { name: "お気に入りに追加" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "お気に入りから外す" })).toBeInTheDocument());
    const storedParts = JSON.parse(window.localStorage.getItem("sebastian.parts.v0") ?? "[]");
    expect(storedParts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "sample-question-intro",
          isFavorite: true,
          updatedAt: "2026-06-11T00:00:00.000Z"
        })
      ])
    );
  });

  it("uses a single image copy action in image mode", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "images" } });

    expect(await screen.findByRole("button", { name: "コピー" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "パスをコピー" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "開く" })).not.toBeInTheDocument();
  });

  it("reloads registered images without reopening the app", async () => {
    window.localStorage.setItem(
      "sebastian.imageFolders.v0",
      JSON.stringify([{ id: "C:\\Images", path: "C:\\Images", addedAt: "2026-06-12T00:00:00.000Z" }])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        const scanCount = tauriCoreMock.invoke.mock.calls.filter(([calledCommand]) => calledCommand === command).length;
        return Promise.resolve(scanCount === 1 ? [sampleImage] : [sampleImage, secondSampleImage]);
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    expect(await screen.findByRole("button", { name: "画像候補: photo-a.jpg" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "画像候補: photo-b.png" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "再読込" }));

    expect(await screen.findByRole("button", { name: "画像候補: photo-b.png" })).toBeInTheDocument();
    expect(tauriCoreMock.invoke.mock.calls.filter(([command]) => command === "scan_image_folder")).toHaveLength(2);
  });

  it("blocks duplicate image reloads while a scan is running", async () => {
    window.localStorage.setItem(
      "sebastian.imageFolders.v0",
      JSON.stringify([{ id: "C:\\Images", path: "C:\\Images", addedAt: "2026-06-12T00:00:00.000Z" }])
    );
    let finishReload: (images: (typeof sampleImage)[]) => void = () => undefined;
    const pendingReload = new Promise<(typeof sampleImage)[]>((resolve) => {
      finishReload = resolve;
    });
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        const scanCount = tauriCoreMock.invoke.mock.calls.filter(([calledCommand]) => calledCommand === command).length;
        return scanCount === 1 ? Promise.resolve([sampleImage]) : pendingReload;
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    expect(await screen.findByRole("button", { name: "画像候補: photo-a.jpg" })).toBeInTheDocument();

    const reloadButton = screen.getByRole("button", { name: "再読込" });
    fireEvent.click(reloadButton);
    fireEvent.click(reloadButton);

    await waitFor(() => expect(screen.getByRole("button", { name: "再読込中" })).toBeDisabled());
    expect(tauriCoreMock.invoke.mock.calls.filter(([command]) => command === "scan_image_folder")).toHaveLength(2);

    finishReload([sampleImage, secondSampleImage]);
    expect(await screen.findByRole("button", { name: "再読込" })).not.toBeDisabled();
  });

  it("shows a short image reload error when a scan fails", async () => {
    window.localStorage.setItem(
      "sebastian.imageFolders.v0",
      JSON.stringify([{ id: "C:\\Images", path: "C:\\Images", addedAt: "2026-06-12T00:00:00.000Z" }])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        const scanCount = tauriCoreMock.invoke.mock.calls.filter(([calledCommand]) => calledCommand === command).length;
        return scanCount === 1 ? Promise.resolve([sampleImage]) : Promise.reject(new Error("disk error"));
      }

      return Promise.resolve(null);
    });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      render(<App />);
      await waitForInitialAppLoad();
      expect(await screen.findByRole("button", { name: "画像候補: photo-a.jpg" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "再読込" }));

      expect(await screen.findByText("画像の再読込に失敗しました。")).toBeInTheDocument();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("reloads registered documents without reopening the app", async () => {
    window.localStorage.setItem(
      "sebastian.documentFolders.v0",
      JSON.stringify([{ id: "C:\\Docs", path: "C:\\Docs", addedAt: "2026-06-12T00:00:00.000Z" }])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "scan_document_folder") {
        const scanCount = tauriCoreMock.invoke.mock.calls.filter(([calledCommand]) => calledCommand === command).length;
        return Promise.resolve(scanCount === 1 ? [samplePdfDocument] : [samplePdfDocument, sampleDocxDocument]);
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });
    expect(await screen.findByRole("button", { name: "文書候補: photosynthesis.pdf" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "文書候補: edo-print.docx" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "再読込" }));

    expect(await screen.findByRole("button", { name: "文書候補: edo-print.docx" })).toBeInTheDocument();
    expect(tauriCoreMock.invoke.mock.calls.filter(([command]) => command === "scan_document_folder")).toHaveLength(2);
  });

  it("suggests the next action when image search has no results", async () => {
    window.localStorage.setItem(
      "sebastian.imageFolders.v0",
      JSON.stringify([{ id: "C:\\Images", path: "C:\\Images", addedAt: "2026-06-12T00:00:00.000Z" }])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([sampleImage]);
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.change(screen.getByRole("textbox", { name: "候補検索" }), { target: { value: "zzzz" } });

    expect(
      await screen.findByText("画像候補はありません。検索語を短くするか、教材セットを切り替えるか、再読込してください。")
    ).toBeInTheDocument();
  });

  it("suggests the next action when document search has no results", async () => {
    window.localStorage.setItem(
      "sebastian.documentFolders.v0",
      JSON.stringify([{ id: "C:\\Docs", path: "C:\\Docs", addedAt: "2026-06-12T00:00:00.000Z" }])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "scan_document_folder") {
        return Promise.resolve([samplePdfDocument]);
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });
    fireEvent.change(screen.getByRole("textbox", { name: "候補検索" }), { target: { value: "zzzz" } });

    expect(
      await screen.findByText("文書候補はありません。検索語を短くするか、教材セットを切り替えるか、再読込してください。")
    ).toBeInTheDocument();
  });

  it("creates a material set and filters image folders linked while it is selected", async () => {
    const biologyImage = {
      ...sampleImage,
      id: "C:\\BioImages\\cell.jpg",
      fileName: "cell.jpg",
      filePath: "C:\\BioImages\\cell.jpg",
      parentPath: "C:\\BioImages",
      parentFolderName: "BioImages"
    };
    const commonImage = {
      ...secondSampleImage,
      id: "C:\\CommonImages\\map.png",
      fileName: "map.png",
      filePath: "C:\\CommonImages\\map.png",
      parentPath: "C:\\CommonImages",
      parentFolderName: "CommonImages"
    };
    tauriCoreMock.invoke.mockImplementation((command: string, args?: { folderPath?: string }) => {
      if (command === "select_image_folder") {
        const selectCount = tauriCoreMock.invoke.mock.calls.filter(([calledCommand]) => calledCommand === command).length;
        return Promise.resolve(selectCount === 1 ? "C:\\BioImages" : "C:\\CommonImages");
      }

      if (command === "scan_image_folder") {
        return Promise.resolve(args?.folderPath === "C:\\BioImages" ? [biologyImage] : [commonImage]);
      }

      if (command === "scan_document_folder") {
        return Promise.resolve([]);
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "教材セット追加" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "教材セット名" }), { target: { value: "生物基礎" } });
    fireEvent.click(screen.getByRole("button", { name: "教材セット保存" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "教材セット名" })).not.toBeInTheDocument());
    const materialSetId = (screen.getByRole("combobox", { name: "教材セット" }) as HTMLSelectElement).value;

    fireEvent.click(screen.getByRole("button", { name: "教材フォルダ" }));
    expect(await screen.findByRole("button", { name: "画像候補: cell.jpg" })).toBeInTheDocument();
    expect(screen.queryByText("C:\\BioImages")).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "教材セット" }), { target: { value: "__all__" } });
    fireEvent.click(screen.getByRole("button", { name: "教材フォルダ" }));
    expect(await screen.findByRole("button", { name: "画像候補: map.png" })).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "教材セット" }), { target: { value: materialSetId } });

    expect(await screen.findByRole("button", { name: "画像候補: cell.jpg" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "画像候補: map.png" })).not.toBeInTheDocument();
  });

  it("links document folders to the selected material set and suggests switching sets on empty results", async () => {
    const biologyDocument = {
      ...samplePdfDocument,
      id: "C:\\BioDocs\\photosynthesis.pdf",
      filePath: "C:\\BioDocs\\photosynthesis.pdf",
      parentPath: "C:\\BioDocs",
      parentFolderName: "BioDocs"
    };
    const testDocument = {
      ...sampleDocxDocument,
      id: "C:\\TestDocs\\exam.docx",
      fileName: "exam.docx",
      filePath: "C:\\TestDocs\\exam.docx",
      parentPath: "C:\\TestDocs",
      parentFolderName: "TestDocs"
    };
    tauriCoreMock.invoke.mockImplementation((command: string, args?: { folderPath?: string }) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "select_image_folder") {
        const selectCount = tauriCoreMock.invoke.mock.calls.filter(([calledCommand]) => calledCommand === command).length;
        return Promise.resolve(selectCount === 1 ? "C:\\BioDocs" : "C:\\TestDocs");
      }

      if (command === "scan_document_folder") {
        return Promise.resolve(args?.folderPath === "C:\\BioDocs" ? [biologyDocument] : [testDocument]);
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "documents" } });

    fireEvent.click(screen.getByRole("button", { name: "教材セット追加" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "教材セット名" }), { target: { value: "生物基礎" } });
    fireEvent.click(screen.getByRole("button", { name: "教材セット保存" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "教材セット名" })).not.toBeInTheDocument());
    const materialSetId = (screen.getByRole("combobox", { name: "教材セット" }) as HTMLSelectElement).value;

    fireEvent.click(screen.getByRole("button", { name: "教材フォルダ" }));
    expect(await screen.findByRole("button", { name: "文書候補: photosynthesis.pdf" })).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "教材セット" }), { target: { value: "__all__" } });
    fireEvent.click(screen.getByRole("button", { name: "教材フォルダ" }));
    expect(await screen.findByRole("button", { name: "文書候補: exam.docx" })).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "教材セット" }), { target: { value: materialSetId } });
    fireEvent.change(screen.getByRole("textbox", { name: "候補検索" }), { target: { value: "exam" } });

    expect(
      await screen.findByText("文書候補はありません。検索語を短くするか、教材セットを切り替えるか、再読込してください。")
    ).toBeInTheDocument();
  });

  it("restores the last selected material set and adds its instructions to AGENT prompts", async () => {
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "codex_agent_turn") {
        return Promise.resolve("Codex回答");
      }

      return Promise.resolve(null);
    });
    const { unmount } = render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "教材セット追加" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "教材セット名" }), { target: { value: "実験プリント" } });
    fireEvent.change(screen.getByRole("textbox", { name: "教材セットAGENT指示" }), {
      target: { value: "安全上の注意、仮説、操作、考察の問いを重視。" }
    });
    fireEvent.click(screen.getByRole("button", { name: "教材セット保存" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "教材セット名" })).not.toBeInTheDocument());
    const selectedMaterialSetId = (screen.getByRole("combobox", { name: "教材セット" }) as HTMLSelectElement).value;
    unmount();

    render(<App />);
    await waitForInitialAppLoad();
    expect(screen.getByRole("combobox", { name: "教材セット" })).toHaveValue(selectedMaterialSetId);

    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));
    fireEvent.change(screen.getByRole("textbox", { name: "AGENT入力" }), {
      target: { value: "考察の問いを作って" }
    });
    fireEvent.click(screen.getByRole("button", { name: "送信" }));

    await waitFor(() =>
      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("codex_agent_turn", {
        effort: "high",
        prompt: expect.stringContaining("安全上の注意、仮説、操作、考察の問いを重視。")
      })
    );
  });

  it("disables image copy while the selected image is being copied", async () => {
    window.localStorage.setItem(
      "sebastian.imageFolders.v0",
      JSON.stringify([{ id: "C:\\Images", path: "C:\\Images", addedAt: "2026-06-12T00:00:00.000Z" }])
    );
    let finishCopy: () => void = () => undefined;
    const pendingCopy = new Promise<void>((resolve) => {
      finishCopy = resolve;
    });
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([sampleImage]);
      }

      if (command === "copy_image_to_clipboard") {
        return pendingCopy;
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "images" } });

    expect(await screen.findByRole("button", { name: "画像候補: photo-a.jpg" })).toBeInTheDocument();
    const copyButton = await screen.findByRole("button", { name: "コピー" });
    fireEvent.click(copyButton);
    fireEvent.click(copyButton);

    await waitFor(() => expect(screen.getByRole("button", { name: "コピー中" })).toBeDisabled());
    expect(tauriCoreMock.invoke).toHaveBeenCalledTimes(2);
    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("copy_image_to_clipboard", {
      filePath: "C:\\Images\\photo-a.jpg"
    });

    finishCopy();
    await waitFor(() => expect(screen.getByRole("button", { name: "コピーしました" })).not.toBeDisabled());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1100));
    });
    expect(screen.getByRole("button", { name: "コピー" })).not.toBeDisabled();
  });

  it("keeps the image copy action available when the preview panel is collapsed", async () => {
    window.localStorage.setItem(
      "sebastian.imageFolders.v0",
      JSON.stringify([{ id: "C:\\Images", path: "C:\\Images", addedAt: "2026-06-12T00:00:00.000Z" }])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([sampleImage]);
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "images" } });

    expect(await screen.findByRole("button", { name: "画像候補: photo-a.jpg" })).toBeInTheDocument();
    const previewSection = getPreviewSection();
    const copyButton = within(previewSection).getByRole("button", { name: "コピー" });
    const previewBody = previewSection.querySelector(".resultPreview");

    expect(screen.getByRole("img", { name: "photo-a.jpg" })).toBeInTheDocument();
    expect(previewBody).not.toContainElement(copyButton);

    const collapseButton = within(previewSection).getByRole("button", { name: "プレビューを閉じる" });
    expect(collapseButton.querySelector(".lucide-chevron-down")).not.toBeNull();
    expect(collapseButton).not.toHaveTextContent("閉じる");
    expect(collapseButton).not.toHaveTextContent("V");

    fireEvent.click(collapseButton);

    expect(screen.queryByRole("img", { name: "photo-a.jpg" })).not.toBeInTheDocument();
    const expandButton = within(previewSection).getByRole("button", { name: "プレビューを開く" });
    expect(expandButton.querySelector(".lucide-chevron-left")).not.toBeNull();
    expect(expandButton.querySelector(".lucide-chevron-right")).toBeNull();
    expect(expandButton).not.toHaveTextContent("開く");
    expect(expandButton).not.toHaveTextContent("＜");

    fireEvent.click(copyButton);

    await waitFor(() =>
      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("copy_image_to_clipboard", {
        filePath: "C:\\Images\\photo-a.jpg"
      })
    );
  });

  it("resets the image preview frame to its default size when the selected image changes", async () => {
    window.localStorage.setItem(
      "sebastian.imageFolders.v0",
      JSON.stringify([{ id: "C:\\Images", path: "C:\\Images", addedAt: "2026-06-12T00:00:00.000Z" }])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([sampleImage, secondSampleImage]);
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "images" } });

    expect(await screen.findByRole("img", { name: "photo-a.jpg" })).toBeInTheDocument();
    const firstPanel = getImagePreviewPanel();
    expect(firstPanel).toHaveStyle({ height: "236px" });

    firstPanel.style.height = "420px";
    fireEvent.click(screen.getByRole("button", { name: "画像候補: photo-b.png" }));

    expect(await screen.findByRole("img", { name: "photo-b.png" })).toBeInTheDocument();
    const secondPanel = getImagePreviewPanel();
    expect(secondPanel).not.toBe(firstPanel);
    expect(secondPanel).toHaveStyle({ height: "236px" });
  });

  it("sends an image preview reference to AGENT without executing immediately", async () => {
    window.localStorage.setItem(
      "sebastian.imageFolders.v0",
      JSON.stringify([{ id: "C:\\Images", path: "C:\\Images", addedAt: "2026-06-12T00:00:00.000Z" }])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([sampleImage]);
      }

      if (command === "codex_agent_turn") {
        return Promise.resolve("Codex回答");
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "images" } });

    expect(await screen.findByRole("button", { name: "画像候補: photo-a.jpg" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "AGENTへ送る: photo-a.jpg" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "コピー: photo-a.jpg" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "AGENTへ送る" }));

    expect(screen.getByRole("button", { name: "AGENT" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("textbox", { name: "AGENT入力" })).toHaveValue(
      "添付画像: photo-a.jpg\nC:\\Images\\photo-a.jpg\n\nここに指示を書く"
    );
    expect(tauriCoreMock.invoke.mock.calls.some(([command]) => command === "codex_agent_turn")).toBe(false);
  });

  it("stops text erasing image requests before local artifact creation", async () => {
    window.localStorage.setItem(
      "sebastian.imageFolders.v0",
      JSON.stringify([{ id: "C:\\Images", path: "C:\\Images", addedAt: "2026-06-12T00:00:00.000Z" }])
    );
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([sampleImage]);
      }

      if (command === "create_agent_image_artifact") {
        return Promise.resolve({
          id: "artifact-1",
          chatId: "agent-thread-default",
          sourceFilePath: "C:\\Images\\photo-a.jpg",
          outputFilePath: "C:\\App\\artifacts\\images\\photo-a.png",
          parentArtifactId: null,
          createdAt: "2026-06-24T00:00:00.000Z",
          prompt: "文字消しして",
          status: "active"
        });
      }

      return Promise.resolve(null);
    });

    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.change(screen.getByRole("combobox", { name: "検索対象" }), { target: { value: "images" } });
    await screen.findByRole("button", { name: "画像候補: photo-a.jpg" });
    fireEvent.click(screen.getByRole("button", { name: "AGENTへ送る" }));
    fireEvent.change(screen.getByRole("textbox", { name: "AGENT入力" }), {
      target: { value: "文字消しして" }
    });
    fireEvent.click(screen.getByRole("button", { name: "送信" }));

    const agentAnswer = await screen.findByRole("textbox", { name: "AGENT回答" });
    expect((agentAnswer as HTMLTextAreaElement).value).toContain("画像によって品質差が大きく");
    expect(tauriCoreMock.invoke.mock.calls.some(([command]) => command === "create_agent_image_artifact")).toBe(false);
  });
});
