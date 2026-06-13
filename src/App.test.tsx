import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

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
        return Promise.resolve("Codex接続の準備ができています。");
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
    expect(screen.getByRole("button", { name: "ローカル検索" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "AGENT" })).toHaveAttribute("aria-pressed", "false");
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
    expect(screen.getByRole("button", { name: "コピー" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "画像フォルダ" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "本文をコピー" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "新規" })).not.toBeInTheDocument();
    expect(screen.getByText("画像フォルダを追加してください。")).toBeInTheDocument();

    expect(screen.queryAllByRole("button", { name: /候補:/ })).toHaveLength(0);
    expect(screen.queryByRole("heading", { name: "パーツ検索" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "パーツ候補" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "作成支援メモ" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "確認問題を作る" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "タイトル" })).not.toBeInTheDocument();
  });

  it("adds a document folder, lists PDF and docx documents, previews metadata, and opens the selected document", async () => {
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "select_document_folder") {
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

    expect(screen.getByRole("button", { name: "文書フォルダ" })).toBeInTheDocument();
    expect(screen.getByText("文書フォルダを追加してください。")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "文書フォルダ" }));

    expect(await screen.findByRole("button", { name: "文書候補: photosynthesis.pdf" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "文書候補: edo-print.docx" })).toBeInTheDocument();

    const preview = getPreviewSection();
    expect(within(preview).getByRole("heading", { name: "photosynthesis.pdf" })).toBeInTheDocument();
    expect(within(preview).getByText("Biology")).toBeInTheDocument();
    expect(within(preview).getByText(".pdf")).toBeInTheDocument();
    expect(within(preview).getByText(new Date(samplePdfDocument.modifiedAt).toLocaleDateString("ja-JP"))).toBeInTheDocument();
    expect(within(preview).getByText("C:\\Docs\\Biology")).toBeInTheDocument();

    fireEvent.click(within(preview).getByRole("button", { name: "外部で開く" }));

    await waitFor(() =>
      expect(tauriCoreMock.invoke).toHaveBeenCalledWith("open_document_file", {
        filePath: "C:\\Docs\\Biology\\photosynthesis.pdf"
      })
    );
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

  it("switches between local search and AGENT with Ctrl+Tab and moves focus", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    const main = screen.getByRole("main");
    fireEvent.keyDown(main, { key: "Tab", ctrlKey: true });

    const agentInput = screen.getByRole("textbox", { name: "AGENT入力" });
    await waitFor(() => expect(agentInput).toHaveFocus());
    expect(screen.getByRole("button", { name: "AGENT" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.keyDown(main, { key: "Tab", ctrlKey: true });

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
    const diagnosticsButton = screen.getByRole("button", { name: "診断" });
    expect(diagnosticsButton).not.toBeDisabled();
  });

  it("shows and persists the adapter selector only when mock agent mode is enabled", async () => {
    vi.stubEnv("VITE_ENABLE_MOCK_AGENT", "true");
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));

    expect(screen.getByText("AGENT / mock")).toBeInTheDocument();
    const adapterSelect = screen.getByRole("combobox", { name: "AGENT接続先" });
    const diagnosticsButton = screen.getByRole("button", { name: "診断" });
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

  it("runs Codex diagnostics when the codex adapter is selected", async () => {
    tauriCoreMock.invoke.mockImplementation((command: string) => {
      if (command === "scan_image_folder") {
        return Promise.resolve([]);
      }

      if (command === "codex_agent_diagnostics") {
        return Promise.resolve("Codex接続の準備ができています。");
      }

      return Promise.resolve(null);
    });
    render(<App />);
    await waitForInitialAppLoad();
    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));

    expect(screen.getByRole("button", { name: "診断" })).not.toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "診断" }));

    expect(await screen.findByText("Codex接続の準備ができています。")).toBeInTheDocument();
    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("codex_agent_diagnostics");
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

      expect(await screen.findByText("AGENT応答に失敗しました")).toBeInTheDocument();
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
    fireEvent.change(screen.getByRole("combobox", { name: "AGENTチャット" }), {
      target: { value: "__new__" }
    });

    const nameInput = screen.getByRole("textbox", { name: "チャット名" });
    expect(nameInput).toHaveFocus();

    fireEvent.change(nameInput, { target: { value: "生物 遺伝子発現" } });
    fireEvent.keyDown(nameInput, { key: "Enter" });

    const chatSelect = screen.getByRole("combobox", { name: "AGENTチャット" });
    expect((chatSelect as HTMLSelectElement).value).toMatch(/^agent-thread-/);
    expect(screen.getByRole("option", { name: "生物 遺伝子発現" })).toBeInTheDocument();
  });

  it("keeps editable answers separated by AGENT chat", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));
    const firstThreadId = (screen.getByRole("combobox", { name: "AGENTチャット" }) as HTMLSelectElement).value;
    fireEvent.change(screen.getByRole("textbox", { name: "AGENT回答" }), { target: { value: "生物の回答" } });

    fireEvent.change(screen.getByRole("combobox", { name: "AGENTチャット" }), {
      target: { value: "__new__" }
    });
    const nameInput = screen.getByRole("textbox", { name: "チャット名" });
    fireEvent.change(nameInput, { target: { value: "化学 酸化還元" } });
    fireEvent.keyDown(nameInput, { key: "Enter" });
    fireEvent.change(screen.getByRole("textbox", { name: "AGENT回答" }), { target: { value: "化学の回答" } });

    fireEvent.change(screen.getByRole("combobox", { name: "AGENTチャット" }), {
      target: { value: firstThreadId }
    });

    expect(screen.getByRole("textbox", { name: "AGENT回答" })).toHaveValue("生物の回答");
  });

  it("renames and deletes an AGENT chat from the right-click menu", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    fireEvent.click(screen.getByRole("button", { name: "AGENT" }));
    fireEvent.change(screen.getByRole("combobox", { name: "AGENTチャット" }), {
      target: { value: "__new__" }
    });
    fireEvent.change(screen.getByRole("textbox", { name: "チャット名" }), { target: { value: "仮チャット" } });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "チャット名" }), { key: "Enter" });

    fireEvent.contextMenu(screen.getByRole("combobox", { name: "AGENTチャット" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "名前の変更" }));
    fireEvent.change(screen.getByRole("textbox", { name: "チャット名" }), { target: { value: "地学 地層" } });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "チャット名" }), { key: "Enter" });

    expect(screen.getByRole("option", { name: "地学 地層" })).toBeInTheDocument();

    fireEvent.contextMenu(screen.getByRole("combobox", { name: "AGENTチャット" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "チャットの削除" }));

    expect(screen.queryByRole("option", { name: "地学 地層" })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "AGENTチャット" })).toHaveValue("agent-thread-default");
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
    expect(screen.getByRole("textbox", { name: "カテゴリ" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "タグ" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "本文" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "保存" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "削除" })).toBeInTheDocument();
  });

  it("records usage history when copying the selected part body without changing updatedAt", async () => {
    render(<App />);
    await waitForInitialAppLoad();

    await switchSearchTargetToParts();
    fireEvent.click(screen.getByRole("button", { name: "本文をコピー" }));

    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        "この単元で扱う出来事は、当時の人々の生活にどのような変化をもたらしたのだろうか。"
      )
    );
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
    await waitFor(() => expect(screen.getByRole("button", { name: "コピー" })).not.toBeDisabled());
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
    expect(collapseButton).toHaveTextContent("V");
    expect(collapseButton).not.toHaveTextContent("閉じる");

    fireEvent.click(collapseButton);

    expect(screen.queryByRole("img", { name: "photo-a.jpg" })).not.toBeInTheDocument();
    const expandButton = within(previewSection).getByRole("button", { name: "プレビューを開く" });
    expect(expandButton).toHaveTextContent("＜");
    expect(expandButton).not.toHaveTextContent("開く");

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
});
