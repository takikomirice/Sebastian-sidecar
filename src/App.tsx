import { Copy, Edit3, ExternalLink, FilePlus2, FolderPlus, RefreshCw, Save, Search, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { createDefaultClipboardAdapter } from "./adapters/clipboard/clipboardAdapter";
import { IconButton } from "./components/IconButton";
import { Section } from "./components/Section";
import { AgentPanel } from "./features/agent/AgentPanel";
import { getNextAppMode, isModeSwitchShortcut } from "./features/agent/agentMode";
import { composeAgentPrompt, loadAgentProfileInstructions } from "./features/agent/agentPrompt";
import {
  addAgentMessage,
  createAgentThread,
  deleteAgentThread,
  getLatestAssistantMessage,
  renameAgentThread,
  updateAgentThreadAnswer
} from "./features/agent/agentThread";
import type { AgentMode, AgentThread, AppMode } from "./features/agent/agentTypes";
import { runCodexAgentDiagnostics } from "./features/ai/codexAgentDiagnostics";
import {
  getInitialAgentReasoningEffort,
  saveAgentReasoningEffort,
  toCodexEffort,
  type AgentReasoningEffort
} from "./features/ai/agentReasoningEffort";
import {
  type AgentAdapterKind,
  createAiAdapterByKind,
  getInitialAgentAdapterKind,
  isMockAgentEnabled,
  saveAgentAdapterKind
} from "./features/ai/aiAdapterFactory";
import { createLocalStorageDocumentRepository } from "./features/documents/documentRepository";
import { getAdjacentDocumentPath } from "./features/documents/documentInteraction";
import { getDocumentSearchResults } from "./features/documents/documentSearch";
import type { DocumentAsset, DocumentFolder } from "./features/documents/documentTypes";
import { createLocalStorageImageAssetsRepository } from "./features/images/imageAssetsRepository";
import { getAdjacentImagePath, getVisibleImageSelectionPath, isImageCopyShortcut } from "./features/images/imageInteraction";
import { getImageSearchResults } from "./features/images/imageSearch";
import { createPart, emptyPartDraft, tagsFromInput, updatePart } from "./features/parts/partFactory";
import { getPartSearchResults, markPartUsed } from "./features/parts/partSearch";
import { createLocalStoragePartsRepository } from "./features/parts/partsRepository";
import { sampleParts } from "./features/parts/sampleParts";
import { DEFAULT_SEARCH_TARGET, SEARCH_TARGET_OPTIONS, isSearchTarget, type SearchTarget } from "./features/search/searchTargets";
import type { ImageAsset, ImageFolder } from "./types/image";
import type { Part, PartDraft } from "./types/part";

const repository = createLocalStoragePartsRepository();
const imageRepository = createLocalStorageImageAssetsRepository();
const documentRepository = createLocalStorageDocumentRepository();
const clipboardAdapter = createDefaultClipboardAdapter();

const IMAGE_PREVIEW_DEFAULT_HEIGHT_PX = 236;

const formatDate = (isoDate: string): string => new Date(isoDate).toLocaleDateString("ja-JP");

const getDocumentPreviewMessage = (document: DocumentAsset): string => {
  if (document.extension.toLocaleLowerCase("ja-JP") === ".pdf") {
    return "PDFは外部アプリで開いて確認できます。";
  }

  return "docxは外部アプリで開いて確認できます。";
};

const draftFromPart = (part: Part): PartDraft => ({
  title: part.title,
  category: part.category,
  tags: part.tags,
  body: part.body
});

const createMessageId = (): string => `agent-message-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const createAgentThreadId = (): string => `agent-thread-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const hasSelectedEditableText = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
    return false;
  }

  return target.selectionStart !== null && target.selectionEnd !== null && target.selectionStart !== target.selectionEnd;
};

const isTextCopyShortcut = (event: KeyboardEvent<HTMLElement>): boolean =>
  (event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase("ja-JP") === "c";

const inferAgentMode = (input: string): AgentMode => {
  if (/調べ|出典|一次情報|資料|論文/.test(input)) {
    return "research";
  }

  if (/変換|発展|標準|基礎|言い換/.test(input)) {
    return "transform";
  }

  return "question";
};

const getUserFacingErrorMessage = (error: unknown, fallbackMessage: string): string => {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  if (typeof error === "string" && error.trim()) {
    return error;
  }

  return fallbackMessage;
};

function App() {
  const isAgentAdapterSelectEnabled = isMockAgentEnabled(import.meta.env);
  const [parts, setParts] = useState<Part[]>([]);
  const [imageFolders, setImageFolders] = useState<ImageFolder[]>([]);
  const [images, setImages] = useState<ImageAsset[]>([]);
  const [documentFolders, setDocumentFolders] = useState<DocumentFolder[]>([]);
  const [documents, setDocuments] = useState<DocumentAsset[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedImagePath, setSelectedImagePath] = useState<string | null>(null);
  const [selectedDocumentPath, setSelectedDocumentPath] = useState<string | null>(null);
  const [searchTarget, setSearchTarget] = useState<SearchTarget>(DEFAULT_SEARCH_TARGET);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<PartDraft>(emptyPartDraft);
  const [tagInput, setTagInput] = useState("");
  const [, setStatus] = useState("準備完了");
  const [isEditing, setIsEditing] = useState(false);
  const [isCopyingImage, setIsCopyingImage] = useState(false);
  const [isOpeningDocument, setIsOpeningDocument] = useState(false);
  const [isReloadingImages, setIsReloadingImages] = useState(false);
  const [isReloadingDocuments, setIsReloadingDocuments] = useState(false);
  const [imageError, setImageError] = useState("");
  const [documentError, setDocumentError] = useState("");
  const [isPreviewCollapsed, setIsPreviewCollapsed] = useState(false);
  const [appMode, setAppMode] = useState<AppMode>("local");
  const [agentThreads, setAgentThreads] = useState<AgentThread[]>(() => [
    createAgentThread({ id: "agent-thread-default", title: "最初のチャット", now: new Date().toISOString() })
  ]);
  const [activeAgentThreadId, setActiveAgentThreadId] = useState("agent-thread-default");
  const [editingAgentThreadId, setEditingAgentThreadId] = useState<string | null>(null);
  const [agentThreadTitleDraft, setAgentThreadTitleDraft] = useState("");
  const [isAgentThreadMenuOpen, setIsAgentThreadMenuOpen] = useState(false);
  const activeAgentThread = useMemo(
    () => agentThreads.find((thread) => thread.id === activeAgentThreadId) ?? agentThreads[0],
    [activeAgentThreadId, agentThreads]
  );
  const [agentInput, setAgentInput] = useState("");
  const [isAgentSending, setIsAgentSending] = useState(false);
  const [agentAdapterKind, setAgentAdapterKind] = useState<AgentAdapterKind>(() =>
    getInitialAgentAdapterKind(import.meta.env)
  );
  const [agentReasoningEffort, setAgentReasoningEffort] = useState<AgentReasoningEffort>(() =>
    getInitialAgentReasoningEffort()
  );
  const [isAgentDiagnosticsRunning, setIsAgentDiagnosticsRunning] = useState(false);
  const [agentStatus, setAgentStatus] = useState("準備完了");
  const [agentError, setAgentError] = useState("");
  const isCopyingImageRef = useRef(false);
  const isReloadingImagesRef = useRef(false);
  const isReloadingDocumentsRef = useRef(false);
  const isAgentSendingRef = useRef(false);
  const selectedImageResultRef = useRef<HTMLButtonElement | null>(null);
  const selectedDocumentResultRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const agentInputRef = useRef<HTMLTextAreaElement | null>(null);
  const aiAdapter = useMemo(() => createAiAdapterByKind(agentAdapterKind), [agentAdapterKind]);

  const selectedPart = useMemo(
    () => parts.find((part) => part.id === selectedId) ?? null,
    [parts, selectedId]
  );

  const searchResults = useMemo(() => getPartSearchResults(parts, query), [parts, query]);
  const imageSearchResults = useMemo(() => getImageSearchResults(images, query), [images, query]);
  const documentSearchResults = useMemo(() => getDocumentSearchResults(documents, query), [documents, query]);
  const selectedImage = useMemo(
    () => images.find((image) => image.filePath === selectedImagePath) ?? null,
    [images, selectedImagePath]
  );
  const selectedDocument = useMemo(
    () => documents.find((document) => document.filePath === selectedDocumentPath) ?? null,
    [documents, selectedDocumentPath]
  );
  const selectedImagePreviewUrl = useMemo(
    () => (selectedImage ? imageRepository.imagePathToPreviewUrl(selectedImage.filePath) : ""),
    [selectedImage]
  );

  const handleSearchPanelKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return;
    }

    const direction = event.key === "ArrowDown" ? "next" : "previous";

    if (searchTarget === "images") {
      const nextPath = getAdjacentImagePath(imageSearchResults, selectedImagePath, direction);

      if (!nextPath) {
        return;
      }

      event.preventDefault();
      setSelectedImagePath(nextPath);
      setStatus("画像を選択中");
      return;
    }

    if (searchTarget !== "documents") {
      return;
    }

    const nextPath = getAdjacentDocumentPath(documentSearchResults, selectedDocumentPath, direction);

    if (!nextPath) {
      return;
    }

    event.preventDefault();
    setSelectedDocumentPath(nextPath);
    setDocumentError("");
    setStatus("文書を選択中");
  };

  useEffect(() => {
    const loadParts = async () => {
      const storedParts = await repository.list();

      if (storedParts.length > 0) {
        setParts(storedParts);
        setSelectedId(storedParts[0].id);
        setDraft(draftFromPart(storedParts[0]));
        setTagInput(storedParts[0].tags.join(", "));
        return;
      }

      for (const part of sampleParts) {
        await repository.save(part);
      }

      setParts(sampleParts);
      setSelectedId(sampleParts[0].id);
      setDraft(draftFromPart(sampleParts[0]));
      setTagInput(sampleParts[0].tags.join(", "));
    };

    void loadParts();
  }, []);

  useEffect(() => {
    const loadImages = async () => {
      try {
        const folders = await imageRepository.listFolders();
        setImageFolders(folders);

        if (folders.length === 0) {
          return;
        }

        const storedImages = await imageRepository.listImages();
        setImages(storedImages);
        setSelectedImagePath(storedImages[0]?.filePath ?? null);
      } catch (error) {
        console.error("Failed to load image folders.", error);
        setImageError("画像フォルダの読み込みに失敗しました。");
        setStatus("画像フォルダの読み込みに失敗しました");
      }
    };

    void loadImages();
  }, []);

  useEffect(() => {
    const loadDocuments = async () => {
      try {
        const folders = await documentRepository.listFolders();
        setDocumentFolders(folders);

        if (folders.length === 0) {
          return;
        }

        const storedDocuments = await documentRepository.listDocuments();
        setDocuments(storedDocuments);
        setSelectedDocumentPath(storedDocuments[0]?.filePath ?? null);
      } catch (error) {
        console.error("Failed to load document folders.", error);
        setDocumentError("文書フォルダの読み込みに失敗しました");
      }
    };

    void loadDocuments();
  }, []);

  useEffect(() => {
    if (searchTarget !== "images") {
      return;
    }

    const nextPath = getVisibleImageSelectionPath(imageSearchResults, selectedImagePath);

    if (nextPath !== selectedImagePath) {
      setSelectedImagePath(nextPath);
    }
  }, [imageSearchResults, searchTarget, selectedImagePath]);

  useEffect(() => {
    if (searchTarget !== "documents") {
      return;
    }

    if (documentSearchResults.length === 0) {
      if (selectedDocumentPath !== null) {
        setSelectedDocumentPath(null);
      }
      return;
    }

    if (selectedDocumentPath && documentSearchResults.some((document) => document.filePath === selectedDocumentPath)) {
      return;
    }

    setSelectedDocumentPath(documentSearchResults[0].filePath);
  }, [documentSearchResults, searchTarget, selectedDocumentPath]);

  useEffect(() => {
    if (searchTarget !== "images") {
      return;
    }

    selectedImageResultRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [searchTarget, selectedImagePath]);

  useEffect(() => {
    if (searchTarget !== "documents") {
      return;
    }

    selectedDocumentResultRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [searchTarget, selectedDocumentPath]);

  useEffect(() => {
    if (appMode === "agent") {
      agentInputRef.current?.focus();
      return;
    }

    searchInputRef.current?.focus();
  }, [appMode]);

  const refreshParts = async (nextSelectedId?: string | null) => {
    const nextParts = await repository.list();
    setParts(nextParts);

    if (nextSelectedId === null) {
      setSelectedId(null);
      return;
    }

    if (nextSelectedId) {
      setSelectedId(nextSelectedId);
    }
  };

  const selectSearchResult = (part: Part) => {
    setSelectedId(part.id);
    setDraft(draftFromPart(part));
    setTagInput(part.tags.join(", "));
    setIsEditing(false);
    setStatus("選択中");
  };

  const selectImageResult = (image: ImageAsset) => {
    setSelectedImagePath(image.filePath);
    setIsEditing(false);
    setStatus("画像を選択中");
  };

  const selectDocumentResult = (document: DocumentAsset) => {
    setSelectedDocumentPath(document.filePath);
    setDocumentError("");
    setIsEditing(false);
    setStatus("文書を選択中");
  };

  const startNewPart = () => {
    setSelectedId(null);
    setDraft(emptyPartDraft());
    setTagInput("");
    setIsEditing(true);
    setStatus("新規作成");
  };

  const addImageFolder = async () => {
    try {
      const folder = await imageRepository.selectAndAddFolder();

      if (!folder) {
        setStatus("画像フォルダ選択をキャンセルしました");
        return;
      }

      const nextFolders = await imageRepository.listFolders();
      const nextImages = await imageRepository.listImages();
      setImageFolders(nextFolders);
      setImages(nextImages);
      setSelectedImagePath(nextImages[0]?.filePath ?? null);
      setImageError("");
      setSearchTarget("images");
      setStatus(`画像フォルダを追加しました: ${folder.path}`);
    } catch (error) {
      console.error("Failed to add image folder.", error);
      setImageError("画像フォルダの追加に失敗しました。");
      setStatus("画像フォルダの追加に失敗しました");
    }
  };

  const addDocumentFolder = async () => {
    try {
      const folder = await documentRepository.selectAndAddFolder();

      if (!folder) {
        setStatus("文書フォルダ選択をキャンセルしました");
        return;
      }

      const nextFolders = await documentRepository.listFolders();
      const nextDocuments = await documentRepository.listDocuments();
      setDocumentFolders(nextFolders);
      setDocuments(nextDocuments);
      setSelectedDocumentPath(nextDocuments[0]?.filePath ?? null);
      setDocumentError("");
      setSearchTarget("documents");
      setStatus(`文書フォルダを追加しました: ${folder.path}`);
    } catch (error) {
      console.error("Failed to add document folder.", error);
      setDocumentError("文書フォルダの追加に失敗しました");
      setStatus("文書フォルダの追加に失敗しました");
    }
  };

  const reloadImages = async () => {
    if (isReloadingImagesRef.current || imageFolders.length === 0) {
      return;
    }

    isReloadingImagesRef.current = true;
    setIsReloadingImages(true);
    setImageError("");
    setStatus("画像を再読込中");

    try {
      const nextFolders = await imageRepository.listFolders();
      const nextImages = await imageRepository.listImages();
      setImageFolders(nextFolders);
      setImages(nextImages);
      setSelectedImagePath(getVisibleImageSelectionPath(nextImages, selectedImagePath));
      setStatus("画像を再読込しました");
    } catch (error) {
      console.error("Failed to reload images.", error);
      setImageError("画像の再読込に失敗しました。");
      setStatus("画像の再読込に失敗しました");
    } finally {
      isReloadingImagesRef.current = false;
      setIsReloadingImages(false);
    }
  };

  const reloadDocuments = async () => {
    if (isReloadingDocumentsRef.current || documentFolders.length === 0) {
      return;
    }

    isReloadingDocumentsRef.current = true;
    setIsReloadingDocuments(true);
    setDocumentError("");
    setStatus("文書を再読込中");

    try {
      const nextFolders = await documentRepository.listFolders();
      const nextDocuments = await documentRepository.listDocuments();
      const nextSelectedPath =
        selectedDocumentPath && nextDocuments.some((document) => document.filePath === selectedDocumentPath)
          ? selectedDocumentPath
          : (nextDocuments[0]?.filePath ?? null);

      setDocumentFolders(nextFolders);
      setDocuments(nextDocuments);
      setSelectedDocumentPath(nextSelectedPath);
      setStatus("文書を再読込しました");
    } catch (error) {
      console.error("Failed to reload documents.", error);
      setDocumentError("文書の再読込に失敗しました。");
      setStatus("文書の再読込に失敗しました");
    } finally {
      isReloadingDocumentsRef.current = false;
      setIsReloadingDocuments(false);
    }
  };

  const savePart = async () => {
    const normalizedDraft = {
      ...draft,
      tags: tagsFromInput(tagInput)
    };
    const part = selectedPart ? updatePart(selectedPart, normalizedDraft) : createPart(normalizedDraft);

    await repository.save(part);
    await refreshParts(part.id);
    setDraft(draftFromPart(part));
    setTagInput(part.tags.join(", "));
    setIsEditing(false);
    setStatus("保存しました");
  };

  const deletePart = async () => {
    if (!selectedPart) {
      return;
    }

    await repository.delete(selectedPart.id);
    await refreshParts(null);
    setDraft(emptyPartDraft());
    setTagInput("");
    setIsEditing(false);
    setStatus("削除しました");
  };

  const copyPartBody = async () => {
    try {
      await clipboardAdapter.writeText(draft.body);

      if (selectedPart) {
        const usedPart = markPartUsed(selectedPart);
        await repository.save(usedPart);
        await refreshParts(usedPart.id);
      }

      setStatus("本文をコピーしました");
    } catch (error) {
      console.error("Failed to copy part body.", error);
      setStatus("コピーに失敗しました");
    }
  };

  const copySelectedImage = async () => {
    if (!selectedImage || isCopyingImageRef.current) {
      return;
    }

    isCopyingImageRef.current = true;
    setIsCopyingImage(true);
    setStatus("画像をコピー中");

    try {
      await imageRepository.copyImageToClipboard(selectedImage.filePath);
      setStatus("画像をコピーしました");
    } catch (error) {
      console.error("Failed to copy image.", error);
      setStatus("画像のコピーに失敗しました");
    } finally {
      isCopyingImageRef.current = false;
      setIsCopyingImage(false);
    }
  };

  const openSelectedDocument = async () => {
    if (!selectedDocument || isOpeningDocument) {
      return;
    }

    setIsOpeningDocument(true);
    setDocumentError("");
    setStatus("文書を開いています");

    try {
      await documentRepository.openDocument(selectedDocument.filePath);
      setStatus("文書を開きました");
    } catch (error) {
      console.error("Failed to open document.", error);
      setIsPreviewCollapsed(false);
      setDocumentError("文書を開けませんでした");
      setStatus("文書を開けませんでした");
    } finally {
      setIsOpeningDocument(false);
    }
  };

  const sendAgentPrompt = async () => {
    const userInput = agentInput.trim();

    if (userInput.length === 0 || isAgentSendingRef.current || !activeAgentThread) {
      return;
    }

    isAgentSendingRef.current = true;
    const userMessageAt = new Date().toISOString();
    const nextThread = addAgentMessage(activeAgentThread, {
      id: createMessageId(),
      role: "user",
      content: userInput,
      now: userMessageAt
    });
    setAgentThreads((current) => current.map((thread) => (thread.id === nextThread.id ? nextThread : thread)));
    setAgentError("");
    setAgentStatus("考え中");
    setIsAgentSending(true);

    try {
      const prompt = composeAgentPrompt({
        profileInstructions: loadAgentProfileInstructions(),
        userInput
      });
      const response = await aiAdapter.createAgentResponse({
        mode: inferAgentMode(userInput),
        prompt,
        reasoningEffort: toCodexEffort(agentReasoningEffort),
        userInput
      });
      const threadWithResponse = addAgentMessage(nextThread, {
        id: createMessageId(),
        role: "assistant",
        content: response,
        now: new Date().toISOString()
      });
      const threadWithAnswer = updateAgentThreadAnswer(threadWithResponse, {
        answerDraft: response,
        now: new Date().toISOString()
      });
      setAgentThreads((current) =>
        current.map((thread) => (thread.id === threadWithAnswer.id ? threadWithAnswer : thread))
      );
      setAgentStatus("応答しました");
    } catch (error) {
      console.error("Failed to create AGENT response.", error);
      setAgentError(getUserFacingErrorMessage(error, "AGENT応答に失敗しました"));
      setAgentStatus("");
    } finally {
      isAgentSendingRef.current = false;
      setIsAgentSending(false);
    }
  };

  const changeAgentAdapterKind = (kind: AgentAdapterKind) => {
    setAgentAdapterKind(kind);
    saveAgentAdapterKind(kind);
    setAgentError("");
    setAgentStatus(kind === "codex" ? "Codex接続を選択しました" : "mock接続を選択しました");
  };

  const changeAgentReasoningEffort = (effort: AgentReasoningEffort) => {
    setAgentReasoningEffort(effort);
    saveAgentReasoningEffort(effort);
  };

  const runAgentDiagnostics = async () => {
    if (agentAdapterKind !== "codex" || isAgentDiagnosticsRunning) {
      return;
    }

    setIsAgentDiagnosticsRunning(true);
    setAgentError("");
    setAgentStatus("診断中");

    try {
      const message = await runCodexAgentDiagnostics();
      setAgentStatus(message);
    } finally {
      setIsAgentDiagnosticsRunning(false);
    }
  };

  const updateActiveAgentThread = (updater: (thread: AgentThread) => AgentThread) => {
    if (!activeAgentThread) {
      return;
    }

    const nextThread = updater(activeAgentThread);
    setAgentThreads((current) => current.map((thread) => (thread.id === nextThread.id ? nextThread : thread)));
  };

  const createNewAgentThread = () => {
    const now = new Date().toISOString();
    const thread = createAgentThread({
      id: createAgentThreadId(),
      title: "新しいチャット",
      now
    });
    setAgentThreads((current) => [...current, thread]);
    setActiveAgentThreadId(thread.id);
    setEditingAgentThreadId(thread.id);
    setAgentThreadTitleDraft(thread.title);
    setIsAgentThreadMenuOpen(false);
    setAgentInput("");
    setAgentStatus("チャット名を入力");
    setAgentError("");
  };

  const commitAgentThreadTitle = () => {
    if (!editingAgentThreadId) {
      return;
    }

    setAgentThreads((current) =>
      current.map((thread) =>
        thread.id === editingAgentThreadId
          ? renameAgentThread(thread, {
              title: agentThreadTitleDraft,
              now: new Date().toISOString()
            })
          : thread
      )
    );
    setEditingAgentThreadId(null);
    setAgentThreadTitleDraft("");
    setAgentStatus("準備完了");
  };

  const startRenamingActiveAgentThread = () => {
    if (!activeAgentThread) {
      return;
    }

    setEditingAgentThreadId(activeAgentThread.id);
    setAgentThreadTitleDraft(activeAgentThread.title);
    setIsAgentThreadMenuOpen(false);
  };

  const deleteActiveAgentThread = () => {
    if (!activeAgentThread || agentThreads.length <= 1) {
      setIsAgentThreadMenuOpen(false);
      return;
    }

    const result = deleteAgentThread(agentThreads, activeAgentThread.id);
    setAgentThreads(result.threads);
    setActiveAgentThreadId(result.nextActiveThreadId ?? result.threads[0]?.id ?? "agent-thread-default");
    setAgentInput("");
    setIsAgentThreadMenuOpen(false);
    setAgentStatus("チャットを削除しました");
  };

  const copyLatestAgentAnswer = async () => {
    const latestAnswer =
      activeAgentThread?.answerDraft.trim() || (activeAgentThread ? getLatestAssistantMessage(activeAgentThread)?.content : "");

    if (!latestAnswer) {
      return;
    }

    try {
      await clipboardAdapter.writeText(latestAnswer);
      setAgentStatus("コピーしました");
      setAgentError("");
    } catch (error) {
      console.error("Failed to copy AGENT answer.", error);
      setAgentError("AGENT回答のコピーに失敗しました");
    }
  };

  const handleAppKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (isModeSwitchShortcut(event)) {
      // TODO: IME composition state should be considered if Ctrl+Tab handling interferes with Japanese input.
      event.preventDefault();
      setAppMode((current) => getNextAppMode(current));
      return;
    }

    if (appMode === "agent" && isTextCopyShortcut(event) && !hasSelectedEditableText(event.target)) {
      event.preventDefault();
      void copyLatestAgentAnswer();
      return;
    }

    if (
      appMode !== "local" ||
      searchTarget !== "images" ||
      !selectedImage ||
      isCopyingImageRef.current ||
      !isImageCopyShortcut(event)
    ) {
      return;
    }

    event.preventDefault();
    void copySelectedImage();
  };

  const toggleFavorite = async () => {
    if (!selectedPart) {
      return;
    }

    try {
      const nextPart = {
        ...selectedPart,
        isFavorite: !selectedPart.isFavorite
      };
      await repository.save(nextPart);
      await refreshParts(nextPart.id);
      setStatus(nextPart.isFavorite ? "お気に入りに追加しました" : "お気に入りを解除しました");
    } catch (error) {
      console.error("Failed to toggle favorite part.", error);
      setStatus("お気に入り更新に失敗しました");
    }
  };

  const previewActions = (
    <>
      {searchTarget === "images" ? (
        <IconButton
          disabled={!selectedImage || isCopyingImage}
          icon={<Copy size={14} />}
          label={isCopyingImage ? "コピー中" : "コピー"}
          onClick={copySelectedImage}
          variant="primary"
        />
      ) : searchTarget === "documents" ? (
        <IconButton
          disabled={!selectedDocument || isOpeningDocument}
          icon={<ExternalLink size={14} />}
          label={isOpeningDocument ? "起動中" : "外部で開く"}
          onClick={openSelectedDocument}
          variant="primary"
        />
      ) : (
        <IconButton icon={<Copy size={14} />} label="本文をコピー" onClick={copyPartBody} variant="primary" />
      )}
      <button
        aria-controls="preview-body"
        aria-expanded={!isPreviewCollapsed}
        aria-label={isPreviewCollapsed ? "プレビューを開く" : "プレビューを閉じる"}
        className="button previewToggleButton"
        onClick={() => setIsPreviewCollapsed((current) => !current)}
        type="button"
      >
        {isPreviewCollapsed ? "＜" : "V"}
      </button>
    </>
  );

  return (
    <main className="appShell" onKeyDown={handleAppKeyDown}>
      <div className="modeSwitcher" aria-label="表示モード">
        <button
          aria-pressed={appMode === "local"}
          className={`modeTab ${appMode === "local" ? "active" : ""}`}
          onClick={() => setAppMode("local")}
          type="button"
        >
          ローカル検索
        </button>
        <button
          aria-pressed={appMode === "agent"}
          className={`modeTab ${appMode === "agent" ? "active" : ""}`}
          onClick={() => setAppMode("agent")}
          type="button"
        >
          AGENT
        </button>
      </div>

      {appMode === "agent" ? (
        <AgentPanel
          activeThreadId={activeAgentThread?.id ?? activeAgentThreadId}
          adapterKind={agentAdapterKind}
          answer={activeAgentThread?.answerDraft ?? ""}
          editingThreadId={editingAgentThreadId}
          error={agentError}
          input={agentInput}
          inputRef={agentInputRef}
          isAdapterSelectEnabled={isAgentAdapterSelectEnabled}
          isDiagnosticsRunning={isAgentDiagnosticsRunning}
          isThreadMenuOpen={isAgentThreadMenuOpen}
          isSending={isAgentSending}
          onAdapterKindChange={changeAgentAdapterKind}
          onAnswerChange={(answerDraft) =>
            updateActiveAgentThread((thread) =>
              updateAgentThreadAnswer(thread, {
                answerDraft,
                now: new Date().toISOString()
              })
            )
          }
          onCloseThreadMenu={() => setIsAgentThreadMenuOpen(false)}
          onCommitThreadTitle={commitAgentThreadTitle}
          onCreateThread={createNewAgentThread}
          onDeleteThread={deleteActiveAgentThread}
          onInputChange={setAgentInput}
          onRenameThread={startRenamingActiveAgentThread}
          onReasoningEffortChange={changeAgentReasoningEffort}
          onRunDiagnostics={runAgentDiagnostics}
          onSend={sendAgentPrompt}
          onThreadContextMenu={() => setIsAgentThreadMenuOpen(true)}
          onThreadSelect={(threadId) => {
            setActiveAgentThreadId(threadId);
            setAgentInput("");
            setAgentError("");
            setAgentStatus("準備完了");
            setIsAgentThreadMenuOpen(false);
          }}
          onThreadTitleDraftChange={setAgentThreadTitleDraft}
          status={agentStatus}
          threadTitleDraft={agentThreadTitleDraft}
          threads={agentThreads}
          reasoningEffort={agentReasoningEffort}
        />
      ) : (
        <>
          <section className="section searchPanel" aria-label="候補検索" onKeyDown={handleSearchPanelKeyDown}>
        <div className="searchRow">
          <label className="searchBox">
            <Search size={16} aria-hidden="true" />
            <select
              aria-label="検索対象"
              className="searchTargetSelect"
              value={searchTarget}
              onChange={(event) => {
                if (isSearchTarget(event.target.value)) {
                  setSearchTarget(event.target.value);
                }
                setIsEditing(false);
                setImageError("");
                setDocumentError("");
              }}
            >
              {SEARCH_TARGET_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <input
              aria-label="候補検索"
              className="searchInput"
              ref={searchInputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={
                searchTarget === "parts"
                  ? "タイトル、カテゴリ、タグ、本文"
                  : searchTarget === "documents"
                    ? "ファイル名、フォルダ、拡張子、更新日"
                    : "ファイル名、フォルダ、拡張子"
              }
            />
          </label>
          <div className="searchActions">
            {searchTarget === "parts" ? (
              <IconButton icon={<FilePlus2 size={14} />} label="新規" onClick={startNewPart} />
            ) : searchTarget === "documents" ? (
              <>
                <IconButton
                  disabled={documentFolders.length === 0 || isReloadingDocuments}
                  icon={<RefreshCw size={14} />}
                  label={isReloadingDocuments ? "再読込中" : "再読込"}
                  onClick={reloadDocuments}
                />
                <IconButton icon={<FolderPlus size={14} />} label="文書フォルダ" onClick={addDocumentFolder} />
              </>
            ) : (
              <>
                <IconButton
                  disabled={imageFolders.length === 0 || isReloadingImages}
                  icon={<RefreshCw size={14} />}
                  label={isReloadingImages ? "再読込中" : "再読込"}
                  onClick={reloadImages}
                />
                <IconButton icon={<FolderPlus size={14} />} label="画像フォルダ" onClick={addImageFolder} />
              </>
            )}
          </div>
        </div>
        <div className="resultList">
          {searchTarget === "parts"
            ? searchResults.map((part) => (
                <button
                  aria-label={`候補: ${part.title}`}
                  className={`resultRow ${part.id === selectedId ? "selected" : ""}`}
                  key={part.id}
                  onClick={() => selectSearchResult(part)}
                  type="button"
                >
                  <span className="resultMain">
                    <strong>
                      {part.isFavorite ? <span className="resultFavorite" aria-hidden="true">★ </span> : null}
                      {part.title}
                    </strong>
                    <span>{part.category || "未分類"}</span>
                  </span>
                  <span className="resultTags">{part.tags.join(", ") || "タグなし"}</span>
                </button>
              ))
            : searchTarget === "documents"
              ? documentSearchResults.map((document) => (
                  <button
                    aria-label={`文書候補: ${document.fileName}`}
                    className={`resultRow ${document.filePath === selectedDocumentPath ? "selected" : ""}`}
                    key={document.id}
                    onClick={() => selectDocumentResult(document)}
                    ref={document.filePath === selectedDocumentPath ? selectedDocumentResultRef : null}
                    type="button"
                  >
                    <span className="resultMain">
                      <strong>{document.fileName}</strong>
                      <span>{document.parentFolderName || "フォルダなし"}</span>
                    </span>
                    <span className="resultTags">
                      {document.extension} / {formatDate(document.modifiedAt)}
                    </span>
                  </button>
                ))
            : imageSearchResults.map((image) => (
                <button
                  aria-label={`画像候補: ${image.fileName}`}
                  className={`resultRow ${image.filePath === selectedImagePath ? "selected" : ""}`}
                  key={image.id}
                  onClick={() => selectImageResult(image)}
                  ref={image.filePath === selectedImagePath ? selectedImageResultRef : null}
                  type="button"
                >
                  <span className="resultMain">
                    <strong>{image.fileName}</strong>
                    <span>{image.parentFolderName || "フォルダなし"}</span>
                  </span>
                  <span className="resultTags">
                    {image.extension} / {new Date(image.modifiedAt).toLocaleDateString("ja-JP")}
                  </span>
                </button>
              ))}
          {searchTarget === "parts" && searchResults.length === 0 ? (
            <p className="emptyText">候補はありません。検索語を短くするか、新規作成してください。</p>
          ) : null}
          {searchTarget === "images" && imageError ? <p className="errorText listMessage">{imageError}</p> : null}
          {searchTarget === "documents" && documentFolders.length === 0 ? (
            <p className="emptyText">文書フォルダを追加してください。</p>
          ) : null}
          {searchTarget === "documents" && documentFolders.length > 0 && documentSearchResults.length === 0 ? (
            <p className="emptyText">文書候補はありません。検索語を短くするか、再読込してください。</p>
          ) : null}
          {searchTarget === "images" && imageFolders.length === 0 ? (
            <p className="emptyText">画像フォルダを追加してください。</p>
          ) : null}
          {searchTarget === "images" && imageFolders.length > 0 && imageSearchResults.length === 0 ? (
            <p className="emptyText">画像候補はありません。検索語を短くするか、再読込してください。</p>
          ) : null}
        </div>
      </section>

      <Section title="プレビュー" actions={previewActions}>
        {!isPreviewCollapsed ? (
          <div id="preview-body">
            {searchTarget === "images" ? (
              <div
                className="resultPreview imagePreviewPanel"
                key={selectedImage?.filePath ?? "empty-image-preview"}
                style={{ height: IMAGE_PREVIEW_DEFAULT_HEIGHT_PX }}
              >
                {selectedImage ? (
                  <div className="imageFrame">
                    <img alt={selectedImage.fileName} src={selectedImagePreviewUrl} />
                  </div>
                ) : (
                  <p className="bodyPreview">画像フォルダを追加して、候補から画像を選択してください。</p>
                )}
              </div>
            ) : searchTarget === "documents" ? (
              <div className="resultPreview documentPreviewPanel">
                {selectedDocument ? (
                  <>
                    <div className="previewHeader">
                      <div>
                        <h3>{selectedDocument.fileName}</h3>
                        <div className="metadataLine">
                          <span>{selectedDocument.parentFolderName || "フォルダなし"}</span>
                          <span>{selectedDocument.extension}</span>
                          <span>{formatDate(selectedDocument.modifiedAt)}</span>
                        </div>
                      </div>
                    </div>
                    <p className="bodyPreview">{getDocumentPreviewMessage(selectedDocument)}</p>
                    {documentError ? <p className="errorText">{documentError}</p> : null}
                  </>
                ) : (
                  <>
                    <p className="bodyPreview">文書フォルダを追加して、PDFまたはdocxを選択してください。</p>
                    {documentError ? <p className="errorText">{documentError}</p> : null}
                  </>
                )}
              </div>
            ) : !isEditing ? (
              <div className="resultPreview">
                <div className="previewHeader">
                  <div>
                    <h3>{draft.title || "パーツ未選択"}</h3>
                    <div className="metadataLine">
                      <span>{draft.category || "未分類"}</span>
                      <span>{draft.tags.length ? draft.tags.join(", ") : "タグなし"}</span>
                    </div>
                  </div>
                  <div className="previewActions">
                    <button
                      aria-label={selectedPart?.isFavorite ? "お気に入りから外す" : "お気に入りに追加"}
                      className={`starButton ${selectedPart?.isFavorite ? "active" : ""}`}
                      disabled={!selectedPart}
                      onClick={toggleFavorite}
                      title={selectedPart?.isFavorite ? "お気に入りから外す" : "お気に入りに追加"}
                      type="button"
                    >
                      {selectedPart?.isFavorite ? "★" : "☆"}
                    </button>
                    <IconButton
                      disabled={!selectedPart}
                      icon={<Edit3 size={14} />}
                      label="編集"
                      onClick={() => setIsEditing(true)}
                    />
                  </div>
                </div>
                <p className="bodyPreview">
                  {draft.body || "候補からパーツを選択するか、新規作成してください。"}
                </p>
              </div>
            ) : (
              <div className="editPanel">
                <div className="formGrid">
                  <label>
                    タイトル
                    <input
                      value={draft.title}
                      onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
                    />
                  </label>
                  <label>
                    カテゴリ
                    <input
                      value={draft.category}
                      onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))}
                    />
                  </label>
                  <label>
                    タグ
                    <input value={tagInput} onChange={(event) => setTagInput(event.target.value)} />
                  </label>
                  <label className="wide">
                    本文
                    <textarea
                      value={draft.body}
                      onChange={(event) => setDraft((current) => ({ ...current, body: event.target.value }))}
                      rows={4}
                    />
                  </label>
                </div>
                <div className="buttonRow compact">
                  <IconButton icon={<Save size={14} />} label="保存" onClick={savePart} variant="primary" />
                  <IconButton
                    disabled={!selectedPart}
                    icon={<Trash2 size={14} />}
                    label="削除"
                    onClick={deletePart}
                    variant="danger"
                  />
                  <IconButton icon={<X size={14} />} label="閉じる" onClick={() => setIsEditing(false)} />
                </div>
              </div>
            )}
          </div>
        ) : null}
      </Section>
        </>
      )}
    </main>
  );
}

export default App;
