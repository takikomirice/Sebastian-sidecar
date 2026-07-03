import {
  Bot,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  FilePlus2,
  FolderPlus,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { createDefaultClipboardAdapter } from "./adapters/clipboard/clipboardAdapter";
import { IconButton } from "./components/IconButton";
import { Section } from "./components/Section";
import { StatusBubble, type BubbleMessage, type BubbleTone } from "./components/StatusBubble";
import { AgentPanel } from "./features/agent/AgentPanel";
import {
  createAgentAttachmentInput,
  isImageAttachmentDraft,
  type AgentAttachmentDraft,
  type AgentAttachmentKind
} from "./features/agent/agentAttachment";
import {
  MANUAL_IMAGE_EDIT_WARNING,
  OUT_OF_PLAN_PROCESSING_WARNING,
  requestsLocalImageProcessing,
  requiresManualImageEditWarning,
  requiresOutOfPlanProcessingWarning
} from "./features/agent/agentBillingGuard";
import {
  createAgentArtifactsRepository,
  type AgentArtifact
} from "./features/agent/agentArtifactsRepository";
import { getAdjacentAppMode, isAppModeSwitchShortcut, type ShortcutDirection } from "./features/agent/agentMode";
import { composeAgentPrompt, loadAgentProfileInstructions } from "./features/agent/agentPrompt";
import {
  addAgentMessage,
  createAgentThread,
  deleteAgentThread,
  getLatestAssistantMessage,
  renameAgentThread,
  updateAgentThreadAnswer
} from "./features/agent/agentThread";
import type { AgentMode, AgentThread, AgentWorkState, AppMode } from "./features/agent/agentTypes";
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
import { CommentsPanel } from "./features/comments/CommentsPanel";
import { matchesCommentQuery, sortCommentsForList } from "./features/comments/commentSearch";
import {
  DEFAULT_COMMENT_SET_ID,
  DEFAULT_COMMENT_SET_NAME,
  emptyCommentDraft,
  type CommentDraft,
  type CommentItem,
  type CommentSet
} from "./features/comments/commentTypes";
import { getAdjacentDocumentPath } from "./features/documents/documentInteraction";
import { getDocumentSearchResults, type DocumentSearchResult } from "./features/documents/documentSearch";
import type { DocxImageAsset, DocumentAsset, DocumentFolder } from "./features/documents/documentTypes";
import {
  createAssetBrowseFolders,
  filterAssetsByBrowseFolder,
  sortBrowseAssets,
  type AssetBrowseFolder
} from "./features/files/fileBrowse";
import {
  ASSET_SORT_OPTIONS,
  getInitialAssetSortMode,
  saveAssetSortMode,
  type AssetSortMode
} from "./features/files/assetSort";
import { getAdjacentImagePath, getVisibleImageSelectionPath, isImageCopyShortcut } from "./features/images/imageInteraction";
import { getImageSearchResults } from "./features/images/imageSearch";
import { ALL_MATERIAL_SETS_ID } from "./features/materialSets/materialSetsRepository";
import { createPart, emptyPartDraft, updatePart } from "./features/parts/partFactory";
import { getPartSearchResults, markPartUsed } from "./features/parts/partSearch";
import { sampleParts } from "./features/parts/sampleParts";
import { HighlightedText } from "./features/search/queryHighlight";
import { DEFAULT_SEARCH_TARGET, SEARCH_TARGET_OPTIONS, isSearchTarget, type SearchTarget } from "./features/search/searchTargets";
import { createAppStorage } from "./features/storage/appStorage";
import type { DocumentText, MaterialSet, SqliteAssetFolder } from "./features/storage/sqliteDatabase";
import type { ImageAsset, ImageFolder } from "./types/image";
import type { Part, PartDraft } from "./types/part";

const appStorage = createAppStorage();
const commentsRepository = appStorage.commentsRepository;
const agentThreadsRepository = appStorage.agentThreadsRepository;
const agentArtifactsRepository = createAgentArtifactsRepository();
const repository = appStorage.partsRepository;
const imageRepository = appStorage.imageRepository;
const documentRepository = appStorage.documentRepository;
const materialSetsRepository = appStorage.materialSetsRepository;
const clipboardAdapter = createDefaultClipboardAdapter();

const IMAGE_PREVIEW_DEFAULT_HEIGHT_PX = 236;
const DOCX_BODY_PREVIEW_CHAR_LIMIT = 4000;
const AGENT_ARTIFACT_FOLDER_NAME = "AGENT生成物";
const AGENT_ARTIFACT_FOLDER_DISPLAY_NAME = "AGENT生成物（全教材セット共通）";

const INITIAL_AGENT_WORK_STATE: AgentWorkState = {
  summary: "待機中",
  status: "idle",
  steps: []
};

type AppDiagnostics = {
  appVersion: string;
  productName: string;
  identifier: string;
  appDataDir: string;
  sqliteDatabasePath: string;
  sqliteDatabaseExists: boolean;
  appMetaReadable: boolean;
  appMetaError: string | null;
};
const BROWSE_PAGE_SIZE = 100;
const COPY_FEEDBACK_MS = 1000;
const BUBBLE_FEEDBACK_MS = 1800;
const OFFICE_PART_MANUAL_COPY_MESSAGE = "開いたアプリで Ctrl+A → Ctrl+C してください";
const OFFICE_PART_AUTO_COPY_FALLBACK_MESSAGE = `自動コピーできませんでした。${OFFICE_PART_MANUAL_COPY_MESSAGE}`;

const getDefaultDuplicateTargetCommentSetId = (
  commentSets: CommentSet[],
  selectedCommentSetId: string
): string => commentSets.find((commentSet) => commentSet.id !== selectedCommentSetId)?.id ?? DEFAULT_COMMENT_SET_ID;

const getPagedResults = <Result,>(results: Result[], limit: number): Result[] => results.slice(0, Math.max(0, limit));

const getImageParentFolderDisplayName = (image: ImageAsset): string => {
  if (image.parentFolderName === AGENT_ARTIFACT_FOLDER_NAME) {
    return AGENT_ARTIFACT_FOLDER_DISPLAY_NAME;
  }

  return image.parentFolderName || "フォルダなし";
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const toAssetModifiedAtIso = (value: unknown): string => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }

  if (typeof value === "string" && value.trim()) {
    return value;
  }

  return new Date(0).toISOString();
};

const fromUnknownImageAsset = (value: unknown): ImageAsset | null => {
  if (!isRecord(value)) {
    return null;
  }

  const { id, fileName, filePath, parentPath, parentFolderName, extension, modifiedAt, size, kind } = value;

  if (
    kind !== "image" ||
    typeof id !== "string" ||
    typeof fileName !== "string" ||
    typeof filePath !== "string" ||
    typeof parentPath !== "string" ||
    typeof parentFolderName !== "string" ||
    typeof extension !== "string"
  ) {
    return null;
  }

  return {
    id,
    fileName,
    filePath,
    parentPath,
    parentFolderName,
    extension,
    modifiedAt: toAssetModifiedAtIso(modifiedAt),
    size: typeof size === "number" && Number.isFinite(size) ? size : undefined,
    kind: "image"
  };
};

const isAppDiagnostics = (value: unknown): value is AppDiagnostics => {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.appVersion === "string" &&
    typeof value.productName === "string" &&
    typeof value.identifier === "string" &&
    typeof value.appDataDir === "string" &&
    typeof value.sqliteDatabasePath === "string" &&
    typeof value.sqliteDatabaseExists === "boolean" &&
    typeof value.appMetaReadable === "boolean" &&
    (value.appMetaError === null || typeof value.appMetaError === "string")
  );
};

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

const isDocxPart = (part: Part | null | undefined): part is Part & { kind: "docx" } =>
  part?.kind === "docx";

const getOfficePartFileName = (part: Part): string => {
  if (!part.filePath) {
    return "保存先なし";
  }

  const pathSegments = part.filePath.split(/[\\/]/).filter(Boolean);
  return pathSegments[pathSegments.length - 1] ?? part.filePath;
};

const normalizePartDraftForSave = (draft: PartDraft): PartDraft => ({
  title: draft.title,
  category: "",
  tags: [],
  body: draft.body
});

const draftFromComment = (comment: CommentItem): CommentDraft => ({
  body: comment.body,
  isFavorite: comment.isFavorite
});

const createMessageId = (): string => `agent-message-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const createAgentThreadId = (): string => `agent-thread-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const createAgentArtifactId = (): string => `agent-artifact-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const getDefaultAgentThreadId = (materialSetId: string): string =>
  materialSetId === ALL_MATERIAL_SETS_ID ? "agent-thread-default" : `agent-thread-default-${materialSetId}`;

const createDefaultAgentThread = (materialSetId: string, now: string): AgentThread =>
  createAgentThread({
    id: getDefaultAgentThreadId(materialSetId),
    materialSetId,
    title: "最初のチャット",
    now
  });

const createCommentId = (): string => `comment-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const createCommentSetId = (): string => `comment-set-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const createOfficePartId = (): string => `part-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const getCommentTitleFromBody = (body: string): string => {
  const normalizedBody = body.trim().replace(/\s+/g, " ");

  if (!normalizedBody) {
    return "無題";
  }

  return normalizedBody.length > 24 ? `${normalizedBody.slice(0, 24)}...` : normalizedBody;
};

const getBulkCommentBodies = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

const hasSelectedEditableText = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
    return false;
  }

  return target.selectionStart !== null && target.selectionEnd !== null && target.selectionStart !== target.selectionEnd;
};

const isTextCopyShortcut = (event: KeyboardEvent<HTMLElement>): boolean =>
  (event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase("ja-JP") === "c";

const isEditableFormTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable
  );
};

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

const isPathInsideFolder = (filePath: string, folderPath: string): boolean => {
  const normalizedFilePath = filePath.replace(/\//g, "\\").toLocaleLowerCase("ja-JP");
  const normalizedFolderPath = folderPath.replace(/\//g, "\\").replace(/\\+$/, "").toLocaleLowerCase("ja-JP");

  return normalizedFilePath === normalizedFolderPath || normalizedFilePath.startsWith(`${normalizedFolderPath}\\`);
};

const normalizePathForLookup = (filePath: string): string => filePath.replace(/\//g, "\\").toLocaleLowerCase("ja-JP");

const isDocxDocument = (document: DocumentAsset): boolean =>
  document.extension.trim().toLocaleLowerCase("ja-JP") === ".docx";

const getDocxBodyStatusLabel = (documentText: DocumentText | null): string => {
  if (!documentText) {
    return "本文未索引";
  }

  if (documentText.status === "failed") {
    return "本文抽出失敗";
  }

  if (documentText.status === "ready") {
    return "本文抽出済み";
  }

  return "本文未索引";
};

const getDocxBodyPreview = (documentText: DocumentText | null): string => {
  if (!documentText) {
    return "docx本文はまだ索引されていません。再読込してください。";
  }

  if (documentText.status === "failed") {
    return documentText.errorMessage?.trim() || "docx本文を抽出できませんでした。";
  }

  if (documentText.status !== "ready") {
    return "docx本文はまだ索引されていません。再読込してください。";
  }

  const extractedText = documentText.extractedText.trim();

  if (!extractedText) {
    return "抽出本文はありません。";
  }

  return extractedText.length > DOCX_BODY_PREVIEW_CHAR_LIMIT
    ? `${extractedText.slice(0, DOCX_BODY_PREVIEW_CHAR_LIMIT)}\n…`
    : extractedText;
};

const filterImagesByMaterialSetFolders = (
  sourceImages: ImageAsset[],
  materialSetFolders: SqliteAssetFolder[]
): ImageAsset[] => {
  const imageFolders = materialSetFolders.filter((folder) => folder.kind === "image");

  if (imageFolders.length === 0) {
    return [];
  }

  return sourceImages.filter((image) =>
    imageFolders.some((folder) => isPathInsideFolder(image.filePath, folder.path))
  );
};

const filterDocumentsByMaterialSetFolders = (
  sourceDocuments: DocumentAsset[],
  materialSetFolders: SqliteAssetFolder[]
): DocumentAsset[] => {
  const documentFolders = materialSetFolders.filter((folder) => folder.kind === "document");

  if (documentFolders.length === 0) {
    return [];
  }

  return sourceDocuments.filter((document) =>
    documentFolders.some((folder) => isPathInsideFolder(document.filePath, folder.path))
  );
};

const getMaterialSetFolderPaths = (materialSetFolders: SqliteAssetFolder[], kind: SqliteAssetFolder["kind"]): string[] =>
  Array.from(new Set(materialSetFolders.filter((folder) => folder.kind === kind).map((folder) => folder.path)));

const getFolderDisplayName = (folderPath: string): string => {
  const normalizedPath = folderPath.trim().replace(/[\\/]+$/, "");
  const folderName = normalizedPath.split(/[\\/]/).filter(Boolean).pop();

  return folderName ?? "";
};

const getMaterialFolderSummary = (folderPaths: string[]): string => {
  const paths = folderPaths.filter((folderPath) => folderPath.trim().length > 0);

  if (paths.length === 0) {
    return "未指定";
  }

  const firstFolderName = paths.map(getFolderDisplayName).find((folderName) => folderName.length > 0);

  if (!firstFolderName) {
    return `教材フォルダ ${paths.length}件`;
  }

  if (paths.length === 1) {
    return firstFolderName;
  }

  return `${firstFolderName} ほか${paths.length - 1}件`;
};

const getFileNameFromPath = (filePath: string): string => filePath.split(/[\\/]/).filter(Boolean).pop() ?? filePath;

const getSelectedBrowseFolderName = (folders: AssetBrowseFolder[], selectedFolderPath: string | null): string =>
  folders.find((folder) => folder.path === selectedFolderPath)?.name ?? "すべてのフォルダ";

const mergeImagesWithAgentArtifacts = (sourceImages: ImageAsset[], artifactImages: ImageAsset[]): ImageAsset[] => {
  const imagesByPath = new Map<string, ImageAsset>();

  for (const image of [...sourceImages, ...artifactImages]) {
    imagesByPath.set(normalizePathForLookup(image.filePath), image);
  }

  return Array.from(imagesByPath.values());
};

function App() {
  const isAgentAdapterSelectEnabled = isMockAgentEnabled(import.meta.env);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentSets, setCommentSets] = useState<CommentSet[]>([]);
  const [parts, setParts] = useState<Part[]>([]);
  const [imageFolders, setImageFolders] = useState<ImageFolder[]>([]);
  const [images, setImages] = useState<ImageAsset[]>([]);
  const [agentArtifactImages, setAgentArtifactImages] = useState<ImageAsset[]>([]);
  const [documentFolders, setDocumentFolders] = useState<DocumentFolder[]>([]);
  const [documents, setDocuments] = useState<DocumentAsset[]>([]);
  const [documentTexts, setDocumentTexts] = useState<DocumentText[]>([]);
  const [materialSets, setMaterialSets] = useState<MaterialSet[]>([]);
  const [selectedMaterialSetId, setSelectedMaterialSetId] = useState(ALL_MATERIAL_SETS_ID);
  const [selectedMaterialSetFolders, setSelectedMaterialSetFolders] = useState<SqliteAssetFolder[]>([]);
  const [selectedMaterialSetPartIds, setSelectedMaterialSetPartIds] = useState<string[]>([]);
  const [isMaterialSetEditorOpen, setIsMaterialSetEditorOpen] = useState(false);
  const [materialSetDraft, setMaterialSetDraft] = useState({ name: "", description: "", agentInstructions: "" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedImagePath, setSelectedImagePath] = useState<string | null>(null);
  const [selectedDocumentPath, setSelectedDocumentPath] = useState<string | null>(null);
  const [searchTarget, setSearchTarget] = useState<SearchTarget>(DEFAULT_SEARCH_TARGET);
  const [query, setQuery] = useState("");
  const [selectedImageBrowseFolderPath, setSelectedImageBrowseFolderPath] = useState<string | null>(null);
  const [selectedDocumentBrowseFolderPath, setSelectedDocumentBrowseFolderPath] = useState<string | null>(null);
  const [browseResultLimit, setBrowseResultLimit] = useState(BROWSE_PAGE_SIZE);
  const [assetSortMode, setAssetSortMode] = useState<AssetSortMode>(() => getInitialAssetSortMode());
  const [isAssetSortMenuOpen, setIsAssetSortMenuOpen] = useState(false);
  const [commentQuery, setCommentQuery] = useState("");
  const [selectedCommentSetId, setSelectedCommentSetId] = useState(DEFAULT_COMMENT_SET_ID);
  const [commentSetDraftId, setCommentSetDraftId] = useState<string | null>(null);
  const [commentSetDraftName, setCommentSetDraftName] = useState("");
  const [isEditingCommentSet, setIsEditingCommentSet] = useState(false);
  const [duplicateTargetCommentSetId, setDuplicateTargetCommentSetId] = useState(DEFAULT_COMMENT_SET_ID);
  const [isCommentDuplicateMode, setIsCommentDuplicateMode] = useState(false);
  const [selectedCommentId, setSelectedCommentId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState<CommentDraft>(emptyCommentDraft);
  const [isEditingComment, setIsEditingComment] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [isBulkAddingComments, setIsBulkAddingComments] = useState(false);
  const [bulkCommentText, setBulkCommentText] = useState("");
  const [bulkCommentStatus, setBulkCommentStatus] = useState("");
  const [draft, setDraft] = useState<PartDraft>(emptyPartDraft);
  const [editingPartId, setEditingPartId] = useState<string | null>(null);
  const [, setStatus] = useState("準備完了");
  const [isEditing, setIsEditing] = useState(false);
  const [isCopyingImage, setIsCopyingImage] = useState(false);
  const [isCopyingDocxImageId, setIsCopyingDocxImageId] = useState<string | null>(null);
  const [copiedActionId, setCopiedActionId] = useState<string | null>(null);
  const [bubbleMessage, setBubbleMessage] = useState<BubbleMessage | null>(null);
  const [isOpeningDocument, setIsOpeningDocument] = useState(false);
  const [isReloadingImages, setIsReloadingImages] = useState(false);
  const [isReloadingDocuments, setIsReloadingDocuments] = useState(false);
  const [imageError, setImageError] = useState("");
  const [documentError, setDocumentError] = useState("");
  const [docxImages, setDocxImages] = useState<DocxImageAsset[]>([]);
  const [isLoadingDocxImages, setIsLoadingDocxImages] = useState(false);
  const [docxImageError, setDocxImageError] = useState("");
  const [officePartPreviewText, setOfficePartPreviewText] = useState("");
  const [isLoadingOfficePartPreview, setIsLoadingOfficePartPreview] = useState(false);
  const [isPreviewCollapsed, setIsPreviewCollapsed] = useState(false);
  const [appMode, setAppMode] = useState<AppMode>("local");
  const [agentThreads, setAgentThreads] = useState<AgentThread[]>(() => [
    createDefaultAgentThread(ALL_MATERIAL_SETS_ID, new Date().toISOString())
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
  const [pendingAgentAttachment, setPendingAgentAttachment] = useState<AgentAttachmentDraft | null>(null);
  const [agentArtifacts, setAgentArtifacts] = useState<AgentArtifact[]>([]);
  const [agentWorkState, setAgentWorkState] = useState<AgentWorkState>(INITIAL_AGENT_WORK_STATE);
  const [isAgentWorkPanelExpanded, setIsAgentWorkPanelExpanded] = useState(false);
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
  const [appDiagnostics, setAppDiagnostics] = useState<AppDiagnostics | null>(null);
  const [appDiagnosticsError, setAppDiagnosticsError] = useState("");
  const [isAppDiagnosticsRunning, setIsAppDiagnosticsRunning] = useState(false);
  const isCopyingImageRef = useRef(false);
  const copiedActionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bubbleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isReloadingImagesRef = useRef(false);
  const isReloadingDocumentsRef = useRef(false);
  const isAgentSendingRef = useRef(false);
  const selectedImageResultRef = useRef<HTMLButtonElement | null>(null);
  const selectedDocumentResultRef = useRef<HTMLButtonElement | null>(null);
  const selectedBrowseFolderButtonRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const agentInputRef = useRef<HTMLTextAreaElement | null>(null);
  const aiAdapter = useMemo(() => createAiAdapterByKind(agentAdapterKind), [agentAdapterKind]);

  const showCopiedAction = (actionId: string) => {
    if (copiedActionTimerRef.current) {
      clearTimeout(copiedActionTimerRef.current);
    }

    setCopiedActionId(actionId);
    copiedActionTimerRef.current = setTimeout(() => {
      setCopiedActionId(null);
      copiedActionTimerRef.current = null;
    }, COPY_FEEDBACK_MS);
  };

  const showBubble = (message: string, tone: BubbleTone = "info"): void => {
    if (bubbleTimerRef.current) {
      clearTimeout(bubbleTimerRef.current);
    }

    setBubbleMessage({
      id: `bubble-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      message,
      tone
    });
    bubbleTimerRef.current = setTimeout(() => {
      setBubbleMessage(null);
      bubbleTimerRef.current = null;
    }, BUBBLE_FEEDBACK_MS);
  };

  const selectedMaterialSet = useMemo(
    () => materialSets.find((materialSet) => materialSet.id === selectedMaterialSetId) ?? null,
    [materialSets, selectedMaterialSetId]
  );
  const isAllMaterialSetsSelected = selectedMaterialSetId === ALL_MATERIAL_SETS_ID;
  const visibleParts = useMemo(
    () =>
      isAllMaterialSetsSelected
        ? parts
        : parts.filter((part) => selectedMaterialSetPartIds.includes(part.id)),
    [isAllMaterialSetsSelected, parts, selectedMaterialSetPartIds]
  );
  const visibleComments = useMemo(
    () => comments.filter((comment) => comment.commentSetId === selectedCommentSetId),
    [comments, selectedCommentSetId]
  );
  const duplicateTargetCommentSets = useMemo(
    () => commentSets.filter((commentSet) => commentSet.id !== selectedCommentSetId),
    [commentSets, selectedCommentSetId]
  );
  const visibleImages = useMemo(
    () =>
      isAllMaterialSetsSelected
        ? mergeImagesWithAgentArtifacts(images, agentArtifactImages)
        : mergeImagesWithAgentArtifacts(
            filterImagesByMaterialSetFolders(images, selectedMaterialSetFolders),
            agentArtifactImages
          ),
    [agentArtifactImages, images, isAllMaterialSetsSelected, selectedMaterialSetFolders]
  );
  const visibleDocuments = useMemo(
    () =>
      isAllMaterialSetsSelected
        ? documents
        : filterDocumentsByMaterialSetFolders(documents, selectedMaterialSetFolders),
    [documents, isAllMaterialSetsSelected, selectedMaterialSetFolders]
  );
  const visibleImageFolderCount =
    (isAllMaterialSetsSelected ? imageFolders.length : selectedMaterialSetFolders.filter((folder) => folder.kind === "image").length) +
    (agentArtifactImages.length > 0 ? 1 : 0);
  const visibleDocumentFolderCount = isAllMaterialSetsSelected
    ? documentFolders.length
    : selectedMaterialSetFolders.filter((folder) => folder.kind === "document").length;
  const selectedMaterialSetFolderPaths = useMemo(
    () => Array.from(new Set(selectedMaterialSetFolders.map((folder) => folder.path))),
    [selectedMaterialSetFolders]
  );
  const selectedMaterialSetFolderSummary = useMemo(
    () => getMaterialFolderSummary(selectedMaterialSetFolderPaths),
    [selectedMaterialSetFolderPaths]
  );
  const isImageIndexEmpty = visibleImageFolderCount > 0 && visibleImages.length === 0;
  const isDocumentIndexEmpty = visibleDocumentFolderCount > 0 && visibleDocuments.length === 0;
  const readyDocumentTextPaths = useMemo(
    () =>
      new Set(
        documentTexts
          .filter((documentText) => documentText.status === "ready" && documentText.extractedText.trim().length > 0)
          .map((documentText) => normalizePathForLookup(documentText.filePath))
      ),
    [documentTexts]
  );
  const imageBrowseFolders = useMemo(() => createAssetBrowseFolders(visibleImages), [visibleImages]);
  const documentBrowseFolders = useMemo(() => createAssetBrowseFolders(visibleDocuments), [visibleDocuments]);
  const folderFilteredImages = useMemo(
    () => filterAssetsByBrowseFolder(visibleImages, selectedImageBrowseFolderPath),
    [selectedImageBrowseFolderPath, visibleImages]
  );
  const folderFilteredDocuments = useMemo(
    () => filterAssetsByBrowseFolder(visibleDocuments, selectedDocumentBrowseFolderPath),
    [selectedDocumentBrowseFolderPath, visibleDocuments]
  );
  const hasVisibleUnindexedDocx = folderFilteredDocuments.some(
    (document) => isDocxDocument(document) && !readyDocumentTextPaths.has(normalizePathForLookup(document.filePath))
  );
  const isBrowseQuery = query.trim().length === 0;

  const selectedPart = useMemo(
    () => visibleParts.find((part) => part.id === selectedId) ?? null,
    [selectedId, visibleParts]
  );
  const editingPart = useMemo(
    () => (editingPartId ? parts.find((part) => part.id === editingPartId) ?? null : null),
    [editingPartId, parts]
  );
  const isCreatingPart = isEditing && editingPartId === null;
  const selectedComment = useMemo(
    () => visibleComments.find((comment) => comment.id === selectedCommentId) ?? null,
    [selectedCommentId, visibleComments]
  );
  const editingComment = useMemo(
    () => (editingCommentId ? comments.find((comment) => comment.id === editingCommentId) ?? null : null),
    [comments, editingCommentId]
  );
  const isCreatingComment = isEditingComment && editingCommentId === null;

  const searchResults = useMemo(() => getPartSearchResults(visibleParts, query), [visibleParts, query]);
  const commentSearchResults = useMemo(
    () => sortCommentsForList(visibleComments.filter((comment) => matchesCommentQuery(comment, commentQuery))),
    [commentQuery, visibleComments]
  );
  const imageSearchMatches = useMemo(
    () =>
      isBrowseQuery
        ? sortBrowseAssets(folderFilteredImages, assetSortMode)
        : getImageSearchResults(folderFilteredImages, query, assetSortMode),
    [assetSortMode, folderFilteredImages, isBrowseQuery, query]
  );
  const imageSearchResults = useMemo(
    () => getPagedResults(imageSearchMatches, browseResultLimit),
    [browseResultLimit, imageSearchMatches]
  );
  const documentSearchMatches = useMemo<DocumentSearchResult[]>(
    () =>
      isBrowseQuery
        ? sortBrowseAssets(folderFilteredDocuments, assetSortMode)
        : getDocumentSearchResults(folderFilteredDocuments, query, documentTexts, assetSortMode),
    [assetSortMode, documentTexts, folderFilteredDocuments, isBrowseQuery, query]
  );
  const documentSearchResults = useMemo<DocumentSearchResult[]>(
    () => getPagedResults(documentSearchMatches, browseResultLimit),
    [browseResultLimit, documentSearchMatches]
  );

  useEffect(() => {
    if (!isCommentDuplicateMode) {
      return;
    }

    if (duplicateTargetCommentSets.some((commentSet) => commentSet.id === duplicateTargetCommentSetId)) {
      return;
    }

    setDuplicateTargetCommentSetId(getDefaultDuplicateTargetCommentSetId(commentSets, selectedCommentSetId));
  }, [commentSets, duplicateTargetCommentSetId, duplicateTargetCommentSets, isCommentDuplicateMode, selectedCommentSetId]);
  const selectedImage = useMemo(
    () => visibleImages.find((image) => image.filePath === selectedImagePath) ?? null,
    [selectedImagePath, visibleImages]
  );
  const selectedDocument = useMemo(
    () => visibleDocuments.find((document) => document.filePath === selectedDocumentPath) ?? null,
    [selectedDocumentPath, visibleDocuments]
  );
  const selectedDocumentText = useMemo(() => {
    if (!selectedDocument) {
      return null;
    }

    return (
      documentTexts.find(
        (documentText) => normalizePathForLookup(documentText.filePath) === normalizePathForLookup(selectedDocument.filePath)
      ) ?? null
    );
  }, [documentTexts, selectedDocument]);
  const selectedDocumentSearchResult = useMemo(
    () => documentSearchResults.find((document) => document.filePath === selectedDocumentPath) ?? null,
    [documentSearchResults, selectedDocumentPath]
  );
  const selectedImagePreviewUrl = useMemo(
    () => (selectedImage ? imageRepository.imagePathToPreviewUrl(selectedImage.filePath) : ""),
    [selectedImage]
  );

  const changeSearchTarget = (nextTarget: SearchTarget) => {
    setSearchTarget(nextTarget);
    setIsEditing(false);
    setImageError("");
    setDocumentError("");
    setIsAssetSortMenuOpen(false);
  };

  const changeAssetSortMode = (nextSortMode: AssetSortMode) => {
    setAssetSortMode(nextSortMode);
    saveAssetSortMode(nextSortMode);
    setIsAssetSortMenuOpen(false);
  };

  const changeSearchTargetByDirection = (direction: ShortcutDirection) => {
    const currentIndex = SEARCH_TARGET_OPTIONS.findIndex((option) => option.value === searchTarget);
    const normalizedIndex = currentIndex >= 0 ? currentIndex : 0;
    const offset = direction === "next" ? 1 : -1;
    const nextIndex = (normalizedIndex + offset + SEARCH_TARGET_OPTIONS.length) % SEARCH_TARGET_OPTIONS.length;
    const nextTarget = SEARCH_TARGET_OPTIONS[nextIndex]?.value;

    if (nextTarget && isSearchTarget(nextTarget)) {
      changeSearchTarget(nextTarget);
    }
  };

  const canUseSearchPanelShortcut = (target: EventTarget | null): boolean =>
    !isEditableFormTarget(target) || target === searchInputRef.current;

  const handleSearchPanelKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing || !canUseSearchPanelShortcut(event.target)) {
      return;
    }

    if (event.altKey && !event.ctrlKey && !event.metaKey && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      changeSearchTargetByDirection(event.key === "ArrowDown" ? "next" : "previous");
      return;
    }

    if (!event.altKey && !event.ctrlKey && !event.metaKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      if (searchTarget !== "images" && searchTarget !== "documents") {
        return;
      }

      const direction = event.key === "ArrowRight" ? "next" : "previous";
      const canMove = direction === "next" ? canSelectNextBrowseFolder : canSelectPreviousBrowseFolder;

      if (!canMove) {
        return;
      }

      event.preventDefault();
      selectAdjacentBrowseFolder(direction);
      return;
    }

    if (event.altKey || event.ctrlKey || event.metaKey || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) {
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

  const refreshMaterialSetLinks = async (materialSetId: string) => {
    if (materialSetId === ALL_MATERIAL_SETS_ID) {
      setSelectedMaterialSetFolders([]);
      setSelectedMaterialSetPartIds([]);
      return;
    }

    const [folders, partIds] = await Promise.all([
      materialSetsRepository.listFolders(materialSetId),
      materialSetsRepository.listPartIds(materialSetId)
    ]);
    setSelectedMaterialSetFolders(folders);
    setSelectedMaterialSetPartIds(partIds);
  };

  const loadDocumentTextsSafely = async (): Promise<DocumentText[]> => {
    try {
      return await documentRepository.listDocumentTexts();
    } catch (error) {
      console.warn("Failed to load document text index. Continuing with metadata-only search.", error);
      return [];
    }
  };

  const loadAgentArtifactImagesSafely = async (): Promise<ImageAsset[]> => {
    try {
      const scannedImages = await agentArtifactsRepository.scanArtifactImages();
      return scannedImages.map(fromUnknownImageAsset).filter((image): image is ImageAsset => image !== null);
    } catch (error) {
      console.warn("Failed to scan AGENT artifact images.", error);
      return [];
    }
  };

  const saveAgentThreadSafely = async (thread: AgentThread): Promise<void> => {
    try {
      await agentThreadsRepository.save(thread);
    } catch (error) {
      console.warn("Failed to save AGENT chat.", error);
      setAgentStatus("チャット保存に失敗しました");
    }
  };

  const loadAgentThreadsForMaterialSet = async (materialSetId: string): Promise<void> => {
    try {
      await appStorage.ensureInitialized();
      const storedThreads = await agentThreadsRepository.list(materialSetId);
      const nextThreads =
        storedThreads.length > 0 ? storedThreads : [createDefaultAgentThread(materialSetId, new Date().toISOString())];

      if (storedThreads.length === 0) {
        await saveAgentThreadSafely(nextThreads[0]);
      }

      setAgentThreads(nextThreads);
      setActiveAgentThreadId(nextThreads[0].id);
      setEditingAgentThreadId(null);
      setAgentThreadTitleDraft("");
      setIsAgentThreadMenuOpen(false);
      setAgentInput("");
      setPendingAgentAttachment(null);
      setAgentArtifacts([]);
      setAgentWorkState(INITIAL_AGENT_WORK_STATE);
      setAgentError("");
    } catch (error) {
      console.error("Failed to load AGENT chats.", error);
      const fallbackThread = createDefaultAgentThread(materialSetId, new Date().toISOString());
      setAgentThreads([fallbackThread]);
      setActiveAgentThreadId(fallbackThread.id);
      setAgentStatus("チャットの読み込みに失敗しました");
    }
  };

  const selectMaterialSet = async (materialSetId: string) => {
    const nextMaterialSetId =
      materialSetId === ALL_MATERIAL_SETS_ID || materialSets.some((materialSet) => materialSet.id === materialSetId)
        ? materialSetId
        : ALL_MATERIAL_SETS_ID;

    setSelectedMaterialSetId(nextMaterialSetId);
    await materialSetsRepository.saveLastSelectedId(nextMaterialSetId);
    await refreshMaterialSetLinks(nextMaterialSetId);
    await loadAgentThreadsForMaterialSet(nextMaterialSetId);
    setSelectedImagePath(null);
    setSelectedDocumentPath(null);
    setSelectedImageBrowseFolderPath(null);
    setSelectedDocumentBrowseFolderPath(null);
    setSelectedId(null);
    setEditingPartId(null);
    setIsEditing(false);
    setDraft(emptyPartDraft());
    setStatus(nextMaterialSetId === ALL_MATERIAL_SETS_ID ? "すべての教材セット" : "教材セットを選択しました");
  };

  useEffect(() => {
    const loadMaterialSets = async () => {
      try {
        await appStorage.ensureInitialized();
        const storedMaterialSets = await materialSetsRepository.list();
        const restoredId = await materialSetsRepository.loadLastSelectedId();
        const nextSelectedId =
          restoredId === ALL_MATERIAL_SETS_ID ||
          storedMaterialSets.some((materialSet) => materialSet.id === restoredId)
            ? restoredId
            : ALL_MATERIAL_SETS_ID;

        setMaterialSets(storedMaterialSets);
        setSelectedMaterialSetId(nextSelectedId);
        await refreshMaterialSetLinks(nextSelectedId);
        await loadAgentThreadsForMaterialSet(nextSelectedId);
      } catch (error) {
        console.error("Failed to load material sets.", error);
        setStatus("教材セットの読み込みに失敗しました");
      }
    };

    void loadMaterialSets();
  }, []);

  useEffect(() => {
    const loadParts = async () => {
      try {
        await appStorage.ensureInitialized();
        const storedParts = await repository.list();

        if (storedParts.length > 0) {
          setParts(storedParts);
          setSelectedId(storedParts[0].id);
          setDraft(draftFromPart(storedParts[0]));
          return;
        }

        for (const part of sampleParts) {
          await repository.save(part);
        }

        setParts(sampleParts);
        setSelectedId(sampleParts[0].id);
        setDraft(draftFromPart(sampleParts[0]));
      } catch (error) {
        console.error("Failed to load parts.", error);
        setStatus("パーツの読み込みに失敗しました");
      }
    };

    void loadParts();
  }, []);

  useEffect(() => {
    const loadComments = async () => {
      try {
        await appStorage.ensureInitialized();
        const [storedCommentSets, storedComments] = await Promise.all([
          commentsRepository.listSets(),
          commentsRepository.list()
        ]);
        const nextCommentSets =
          storedCommentSets.length > 0
            ? storedCommentSets
            : [
                {
                  id: DEFAULT_COMMENT_SET_ID,
                  name: DEFAULT_COMMENT_SET_NAME,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  lastUsedAt: null
                }
              ];

        setCommentSets(nextCommentSets);
        setSelectedCommentSetId((current) =>
          nextCommentSets.some((commentSet) => commentSet.id === current) ? current : DEFAULT_COMMENT_SET_ID
        );
        setDuplicateTargetCommentSetId((current) =>
          nextCommentSets.some((commentSet) => commentSet.id === current) ? current : DEFAULT_COMMENT_SET_ID
        );
        setComments(storedComments);
      } catch (error) {
        console.error("Failed to load comments.", error);
        setStatus("コメントの読み込みに失敗しました");
      }
    };

    void loadComments();
  }, []);

  useEffect(() => {
    const loadImages = async () => {
      try {
        await appStorage.ensureInitialized();
        const [folders, artifactImages] = await Promise.all([
          imageRepository.listFolders(),
          loadAgentArtifactImagesSafely()
        ]);
        setImageFolders(folders);
        setAgentArtifactImages(artifactImages);

        if (folders.length === 0) {
          setSelectedImagePath(artifactImages[0]?.filePath ?? null);
          return;
        }

        const storedImages = await imageRepository.listImages();
        setImages(storedImages);
        setSelectedImagePath(storedImages[0]?.filePath ?? artifactImages[0]?.filePath ?? null);
      } catch (error) {
        console.error("Failed to load image folders.", error);
        setImageError("教材フォルダの読み込みに失敗しました。");
        setStatus("教材フォルダの読み込みに失敗しました");
      }
    };

    void loadImages();
  }, []);

  useEffect(() => {
    const loadDocuments = async () => {
      try {
        await appStorage.ensureInitialized();
        const folders = await documentRepository.listFolders();
        setDocumentFolders(folders);

        if (folders.length === 0) {
          return;
        }

        const [storedDocuments, storedDocumentTexts] = await Promise.all([
          documentRepository.listDocuments(),
          loadDocumentTextsSafely()
        ]);
        setDocuments(storedDocuments);
        setDocumentTexts(storedDocumentTexts);
        setSelectedDocumentPath(storedDocuments[0]?.filePath ?? null);
      } catch (error) {
        console.error("Failed to load document folders.", error);
        setDocumentError("教材フォルダの読み込みに失敗しました");
      }
    };

    void loadDocuments();
  }, []);

  useEffect(() => {
    setBrowseResultLimit(BROWSE_PAGE_SIZE);
  }, [
    query,
    searchTarget,
    selectedMaterialSetId,
    selectedImageBrowseFolderPath,
    selectedDocumentBrowseFolderPath,
    selectedMaterialSetFolders
  ]);

  useEffect(() => {
    if (
      selectedImageBrowseFolderPath &&
      !imageBrowseFolders.some((folder) => folder.path === selectedImageBrowseFolderPath)
    ) {
      setSelectedImageBrowseFolderPath(null);
    }
  }, [imageBrowseFolders, selectedImageBrowseFolderPath]);

  useEffect(() => {
    if (
      selectedDocumentBrowseFolderPath &&
      !documentBrowseFolders.some((folder) => folder.path === selectedDocumentBrowseFolderPath)
    ) {
      setSelectedDocumentBrowseFolderPath(null);
    }
  }, [documentBrowseFolders, selectedDocumentBrowseFolderPath]);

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
    if (searchTarget !== "parts") {
      return;
    }

    if (isCreatingPart) {
      return;
    }

    if (searchResults.length === 0) {
      if (selectedId !== null) {
        setSelectedId(null);
        setDraft(emptyPartDraft());
      }
      return;
    }

    if (selectedId && searchResults.some((part) => part.id === selectedId)) {
      return;
    }

    setSelectedId(searchResults[0].id);
    setDraft(draftFromPart(searchResults[0]));
  }, [isCreatingPart, searchResults, searchTarget, selectedId]);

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
    if (appMode !== "comments") {
      return;
    }

    if (isCreatingComment) {
      return;
    }

    if (commentSearchResults.length === 0) {
      if (selectedCommentId !== null) {
        setSelectedCommentId(null);
        setCommentDraft(emptyCommentDraft());
        setIsEditingComment(false);
        setEditingCommentId(null);
      }
      return;
    }

    if (selectedCommentId && commentSearchResults.some((comment) => comment.id === selectedCommentId)) {
      return;
    }

    setSelectedCommentId(commentSearchResults[0].id);
  }, [appMode, commentSearchResults, isCreatingComment, selectedCommentId]);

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
    let isCancelled = false;

    if (searchTarget !== "documents" || !selectedDocument || !isDocxDocument(selectedDocument)) {
      setDocxImages([]);
      setDocxImageError("");
      setIsLoadingDocxImages(false);
      return () => {
        isCancelled = true;
      };
    }

    setIsLoadingDocxImages(true);
    setDocxImageError("");

    documentRepository
      .listDocxImages(selectedDocument.filePath)
      .then((images) => {
        if (!isCancelled) {
          setDocxImages(Array.isArray(images) ? images : []);
        }
      })
      .catch((error) => {
        console.error("Failed to list docx images.", error);

        if (!isCancelled) {
          setDocxImages([]);
          setDocxImageError("docx内画像抽出失敗");
        }
      })
      .finally(() => {
        if (!isCancelled) {
          setIsLoadingDocxImages(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [searchTarget, selectedDocument]);

  useEffect(() => {
    let isCancelled = false;

    if (searchTarget !== "parts" || !isDocxPart(selectedPart) || !selectedPart.filePath) {
      setOfficePartPreviewText("");
      setIsLoadingOfficePartPreview(false);
      return () => {
        isCancelled = true;
      };
    }

    setOfficePartPreviewText("");
    setIsLoadingOfficePartPreview(true);

    invoke<string>("extract_office_part_text", { filePath: selectedPart.filePath })
      .then((text) => {
        if (!isCancelled) {
          setOfficePartPreviewText(typeof text === "string" ? text : "");
        }
      })
      .catch((error) => {
        console.error("Failed to extract Word part text.", error);

        if (!isCancelled) {
          setOfficePartPreviewText("");
        }
      })
      .finally(() => {
        if (!isCancelled) {
          setIsLoadingOfficePartPreview(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [searchTarget, selectedPart]);

  useEffect(() => {
    if (appMode === "agent") {
      agentInputRef.current?.focus();
      return;
    }

    if (appMode === "local") {
      searchInputRef.current?.focus();
    }
  }, [appMode]);

  useEffect(() => {
    let isCancelled = false;

    if (!activeAgentThread) {
      setAgentArtifacts([]);
      return () => {
        isCancelled = true;
      };
    }

    agentArtifactsRepository
      .listByChat(activeAgentThread.id)
      .then((artifacts) => {
        if (!isCancelled) {
          setAgentArtifacts(artifacts);
        }
      })
      .catch((error) => {
        console.warn("Failed to load AGENT artifacts.", error);

        if (!isCancelled) {
          setAgentArtifacts([]);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [activeAgentThread?.id]);

  useEffect(() => {
    const handleWindowKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (!isAppModeSwitchShortcut(event)) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      setAppMode((current) => getAdjacentAppMode(current, event.key === "ArrowRight" ? "next" : "previous"));
    };

    window.addEventListener("keydown", handleWindowKeyDown, { capture: true });

    return () => {
      window.removeEventListener("keydown", handleWindowKeyDown, { capture: true });
    };
  }, []);

  useEffect(
    () => () => {
      if (copiedActionTimerRef.current) {
        clearTimeout(copiedActionTimerRef.current);
      }

      if (bubbleTimerRef.current) {
        clearTimeout(bubbleTimerRef.current);
      }
    },
    []
  );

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

  const refreshComments = async (nextSelectedId?: string | null) => {
    const nextComments = await commentsRepository.list();
    setComments(nextComments);

    if (nextSelectedId === null) {
      setSelectedCommentId(null);
      return;
    }

    if (nextSelectedId) {
      setSelectedCommentId(nextSelectedId);
    }
  };

  const selectSearchResult = (part: Part) => {
    setSelectedId(part.id);
    setEditingPartId(null);
    setDraft(draftFromPart(part));
    setIsEditing(false);
    setStatus("選択中");
  };

  const selectComment = (comment: CommentItem) => {
    setSelectedCommentId(comment.id);
    setEditingCommentId(null);
    setCommentDraft(draftFromComment(comment));
    setIsEditingComment(false);
    setStatus("コメントを選択中");
  };

  const editComment = (comment: CommentItem) => {
    setSelectedCommentId(comment.id);
    setEditingCommentId(comment.id);
    setCommentDraft(draftFromComment(comment));
    setIsEditingComment(true);
    setIsBulkAddingComments(false);
    setBulkCommentText("");
    setStatus("コメントを編集中");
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

  const sendFileReferenceToAgent = (
    kind: AgentAttachmentKind,
    fileName: string,
    filePath: string,
    parentArtifactId: string | null = null,
    rootSourceFilePath = filePath
  ): void => {
    const attachment: AgentAttachmentDraft = {
      kind,
      fileName,
      filePath,
      rootSourceFilePath,
      parentArtifactId
    };
    setPendingAgentAttachment(attachment);
    setAgentInput(createAgentAttachmentInput(attachment));
    setAppMode("agent");
    setAgentError("");
    setAgentStatus("ファイル参照をAGENT入力に追加しました");
    setAgentWorkState(INITIAL_AGENT_WORK_STATE);
  };

  const sendImageToAgent = (image: ImageAsset): void => {
    sendFileReferenceToAgent("image", image.fileName, image.filePath);
  };

  const sendDocumentToAgent = (document: DocumentAsset): void => {
    sendFileReferenceToAgent("document", document.fileName, document.filePath);
  };

  const setAgentWorkProgress = (
    summary: string,
    status: AgentWorkState["status"],
    activeStepId: string | null,
    completedStepIds: string[]
  ): void => {
    const stepLabels = [
      ["received", "添付ファイルを受け取りました"],
      ["copied", "作業フォルダにコピーしました"],
      ["started", "ローカル画像処理を開始しました"],
      ["processing", "画像処理を実行中です"],
      ["saved", "生成画像を保存しました"],
      ["preview", "プレビューを作成しました"],
      ["done", status === "error" ? "エラーが発生しました" : "完了しました"]
    ] as const;

    setAgentWorkState({
      summary,
      status,
      steps: stepLabels.map(([id, label]) => ({
        id,
        label,
        status:
          status === "error" && id === "done"
            ? "error"
            : completedStepIds.includes(id)
              ? "done"
              : activeStepId === id
                ? "active"
                : "pending"
      }))
    });
  };

  const openMaterialSetEditor = (materialSet: MaterialSet) => {
    setMaterialSetDraft({
      name: materialSet.name,
      description: materialSet.description,
      agentInstructions: materialSet.agentInstructions
    });
    setIsMaterialSetEditorOpen(true);
  };

  const createMaterialSet = async () => {
    try {
      const materialSet = await materialSetsRepository.create({
        name: "新しい教材セット",
        description: "",
        agentInstructions: ""
      });
      const nextMaterialSets = await materialSetsRepository.list();
      setMaterialSets(nextMaterialSets);
      setSelectedMaterialSetId(materialSet.id);
      await materialSetsRepository.saveLastSelectedId(materialSet.id);
      await refreshMaterialSetLinks(materialSet.id);
      await loadAgentThreadsForMaterialSet(materialSet.id);
      openMaterialSetEditor(materialSet);
      setStatus("教材セットを作成しました");
    } catch (error) {
      console.error("Failed to create material set.", error);
      setStatus("教材セットの作成に失敗しました");
    }
  };

  const saveMaterialSet = async () => {
    if (!selectedMaterialSet) {
      return;
    }

    try {
      const materialSet = await materialSetsRepository.update(selectedMaterialSet.id, materialSetDraft);
      const nextMaterialSets = await materialSetsRepository.list();
      setMaterialSets(nextMaterialSets);
      setSelectedMaterialSetId(materialSet.id);
      setIsMaterialSetEditorOpen(false);
      setStatus("教材セットを保存しました");
    } catch (error) {
      console.error("Failed to save material set.", error);
      setStatus("教材セットの保存に失敗しました");
    }
  };

  const deleteSelectedMaterialSet = async () => {
    if (!selectedMaterialSet) {
      return;
    }

    try {
      await materialSetsRepository.delete(selectedMaterialSet.id);
      const nextMaterialSets = await materialSetsRepository.list();
      setMaterialSets(nextMaterialSets);
      setSelectedMaterialSetId(ALL_MATERIAL_SETS_ID);
      await materialSetsRepository.saveLastSelectedId(ALL_MATERIAL_SETS_ID);
      await refreshMaterialSetLinks(ALL_MATERIAL_SETS_ID);
      await loadAgentThreadsForMaterialSet(ALL_MATERIAL_SETS_ID);
      setIsMaterialSetEditorOpen(false);
      setStatus("教材セットを削除しました");
    } catch (error) {
      console.error("Failed to delete material set.", error);
      setStatus("教材セットの削除に失敗しました");
    }
  };

  const startNewPart = () => {
    setSelectedId(null);
    setEditingPartId(null);
    setDraft(emptyPartDraft());
    setIsEditing(true);
    setStatus("新規作成");
  };

  const createWordPart = async () => {
    const partId = createOfficePartId();

    try {
      const filePath = await invoke<string>("create_office_part_file", { partId });
      const savedAt = new Date().toISOString();
      const part: Part = {
        id: partId,
        kind: "docx",
        title: "新しいWordパーツ",
        category: "",
        tags: [],
        body: "",
        filePath,
        createdAt: savedAt,
        updatedAt: savedAt
      };

      await repository.save(part);
      if (!isAllMaterialSetsSelected) {
        await materialSetsRepository.addPart(selectedMaterialSetId, part.id);
        await refreshMaterialSetLinks(selectedMaterialSetId);
      }
      await refreshParts(part.id);
      setDraft(draftFromPart(part));
      setEditingPartId(null);
      setIsEditing(false);
      setStatus("Wordパーツを作成しました");

      try {
        await invoke("open_office_part_file", { filePath });
        const usedPart = markPartUsed(part);
        await repository.save(usedPart);
        await refreshParts(usedPart.id);
        setStatus("Wordパーツを開きました");
      } catch (error) {
        console.error("Failed to open created Word part.", error);
        setStatus("Wordパーツを作成しました。開くには一覧のWordファイル編集ボタンを使ってください");
        showBubble("Wordパーツを開けませんでした", "error");
      }
    } catch (error) {
      console.error("Failed to create Word part.", error);
      setStatus("Wordパーツの作成に失敗しました");
    }
  };

  const startRenamePart = (part: Part | null | undefined): void => {
    if (!part) {
      return;
    }

    setSelectedId(part.id);
    setEditingPartId(part.id);
    setDraft(draftFromPart(part));
    setIsEditing(true);
    setStatus("編集中");
  };

  const startEditSelectedPart = () => {
    startRenamePart(selectedPart);
  };

  const closePartEditor = () => {
    setIsEditing(false);
    setEditingPartId(null);

    if (selectedPart) {
      setDraft(draftFromPart(selectedPart));
    }
  };

  const startNewComment = () => {
    setSelectedCommentId(null);
    setEditingCommentId(null);
    setCommentDraft(emptyCommentDraft());
    setIsEditingComment(true);
    setIsBulkAddingComments(false);
    setBulkCommentText("");
    setBulkCommentStatus("");
    setStatus("新規コメント");
  };

  const closeCommentEditor = () => {
    setIsEditingComment(false);
    setEditingCommentId(null);

    if (selectedComment) {
      setCommentDraft(draftFromComment(selectedComment));
    } else {
      setCommentDraft(emptyCommentDraft());
    }
  };

  const startBulkAddComments = () => {
    setIsEditingComment(false);
    setEditingCommentId(null);
    setCommentDraft(selectedComment ? draftFromComment(selectedComment) : emptyCommentDraft());
    setIsCommentDuplicateMode(false);
    setIsBulkAddingComments(true);
    setBulkCommentStatus("");
    setStatus("コメント一括追加");
  };

  const closeBulkAddComments = () => {
    setIsBulkAddingComments(false);
    setBulkCommentText("");
    setBulkCommentStatus("");
  };

  const addMaterialFolder = async () => {
    try {
      const imageFolder = await imageRepository.selectAndAddFolder();

      if (!imageFolder) {
        setStatus("教材フォルダ選択をキャンセルしました");
        return;
      }

      const documentFolder = await documentRepository.addFolder(imageFolder.path);
      const replacementMaterialSetFolders: SqliteAssetFolder[] = [
        {
          id: `image:${imageFolder.path}`,
          kind: "image",
          path: imageFolder.path,
          addedAt: imageFolder.addedAt,
          updatedAt: imageFolder.addedAt
        },
        {
          id: `document:${documentFolder.path}`,
          kind: "document",
          path: documentFolder.path,
          addedAt: documentFolder.addedAt,
          updatedAt: documentFolder.addedAt
        }
      ];

      if (!isAllMaterialSetsSelected) {
        await materialSetsRepository.replaceFolders(selectedMaterialSetId, [
          { kind: "image", folderPath: imageFolder.path },
          { kind: "document", folderPath: documentFolder.path }
        ]);
        await refreshMaterialSetLinks(selectedMaterialSetId);
      }

      const [nextImageFolders, nextImages, nextDocumentFolders, nextDocuments, nextDocumentTexts] = await Promise.all([
        imageRepository.listFolders(),
        imageRepository.listImages(),
        documentRepository.listFolders(),
        documentRepository.listDocuments(),
        loadDocumentTextsSafely()
      ]);
      setImageFolders(nextImageFolders);
      setImages(nextImages);
      setDocumentFolders(nextDocumentFolders);
      setDocuments(nextDocuments);
      setDocumentTexts(nextDocumentTexts);
      const nextVisibleImages = isAllMaterialSetsSelected
        ? nextImages
        : filterImagesByMaterialSetFolders(nextImages, replacementMaterialSetFolders);
      const nextVisibleDocuments = isAllMaterialSetsSelected
        ? nextDocuments
        : filterDocumentsByMaterialSetFolders(nextDocuments, replacementMaterialSetFolders);
      setSelectedImagePath(getVisibleImageSelectionPath(nextVisibleImages, selectedImagePath));
      setSelectedDocumentPath(
        nextVisibleDocuments.some((document) => document.filePath === selectedDocumentPath)
          ? selectedDocumentPath
          : (nextVisibleDocuments[0]?.filePath ?? null)
      );
      setImageError("");
      setDocumentError("");
      setStatus("教材フォルダを追加しました");
    } catch (error) {
      console.error("Failed to add material folder.", error);
      setImageError("教材フォルダの追加に失敗しました。");
      setDocumentError("教材フォルダの追加に失敗しました。");
      setStatus("教材フォルダの追加に失敗しました");
    }
  };

  const reloadImages = async () => {
    if (isReloadingImagesRef.current || visibleImageFolderCount === 0) {
      return;
    }

    isReloadingImagesRef.current = true;
    setIsReloadingImages(true);
    setImageError("");
    setStatus("画像を再読込中");

    try {
      const nextFolders = await imageRepository.listFolders();
      const reloadFolderPaths = isAllMaterialSetsSelected
        ? undefined
        : getMaterialSetFolderPaths(selectedMaterialSetFolders, "image");
      const nextImages = await imageRepository.reloadImages(reloadFolderPaths);
      setImageFolders(nextFolders);
      setImages(nextImages);
      setSelectedImagePath(getVisibleImageSelectionPath(nextImages, selectedImagePath));
      setStatus(isAllMaterialSetsSelected ? "画像を再読込しました" : "教材セットの画像を再読込しました");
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
    if (isReloadingDocumentsRef.current || visibleDocumentFolderCount === 0) {
      return;
    }

    isReloadingDocumentsRef.current = true;
    setIsReloadingDocuments(true);
    setDocumentError("");
    setStatus("文書を再読込中");

    try {
      const nextFolders = await documentRepository.listFolders();
      const reloadFolderPaths = isAllMaterialSetsSelected
        ? undefined
        : getMaterialSetFolderPaths(selectedMaterialSetFolders, "document");
      const nextDocuments = await documentRepository.reloadDocuments(reloadFolderPaths);
      const nextDocumentTexts = await loadDocumentTextsSafely();
      const nextSelectedPath =
        selectedDocumentPath && nextDocuments.some((document) => document.filePath === selectedDocumentPath)
          ? selectedDocumentPath
          : (nextDocuments[0]?.filePath ?? null);

      setDocumentFolders(nextFolders);
      setDocuments(nextDocuments);
      setDocumentTexts(nextDocumentTexts);
      setSelectedDocumentPath(nextSelectedPath);
      setStatus(isAllMaterialSetsSelected ? "文書を再読込しました" : "教材セットの文書を再読込しました");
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
    const normalizedDraft = normalizePartDraftForSave(draft);
    const part = editingPartId
      ? (editingPart ? updatePart(editingPart, normalizedDraft) : null)
      : createPart(normalizedDraft);

    if (!part) {
      setStatus("選択したパーツが見つかりません");
      return;
    }

    try {
      await repository.save(part);
      if (!isAllMaterialSetsSelected) {
        await materialSetsRepository.addPart(selectedMaterialSetId, part.id);
        await refreshMaterialSetLinks(selectedMaterialSetId);
      }
      await refreshParts(part.id);
      setDraft(draftFromPart(part));
      setEditingPartId(null);
      setIsEditing(false);
      setStatus("保存しました");
    } catch (error) {
      console.error("Failed to save part.", error);
      setStatus("保存に失敗しました");
    }
  };

  const deletePart = async () => {
    if (!editingPart) {
      return;
    }

    const partToDelete = editingPart;
    let didFailToDeleteWordFile = false;

    try {
      if (isDocxPart(partToDelete) && partToDelete.filePath) {
        try {
          await invoke("delete_office_part_file", { filePath: partToDelete.filePath });
        } catch (error) {
          didFailToDeleteWordFile = true;
          console.warn("Failed to delete Word part file.", error);
        }
      }

      await repository.delete(partToDelete.id);
      await refreshParts(null);
      setDraft(emptyPartDraft());
      setEditingPartId(null);
      setIsEditing(false);
      if (didFailToDeleteWordFile) {
        setStatus("一覧から削除しました。Wordファイルは削除できませんでした");
        showBubble("Wordファイルは削除できませんでした", "warning");
      } else {
        setStatus("削除しました");
      }
    } catch (error) {
      console.error("Failed to delete part.", error);
      setStatus("削除に失敗しました");
    }
  };

  const markOfficePartUsed = async (part: Part): Promise<void> => {
    const usedPart = markPartUsed(part);
    await repository.save(usedPart);
    await refreshParts(usedPart.id);
  };

  const openOfficePartFile = async (part: Part & { kind: "docx" }): Promise<void> => {
    if (!part.filePath) {
      throw new Error("Word part file path is missing.");
    }

    await invoke("open_office_part_file", { filePath: part.filePath });
    await markOfficePartUsed(part);
  };

  const openOfficePart = async (partToOpen?: Part): Promise<boolean> => {
    const part = partToOpen ?? selectedPart;

    if (!isDocxPart(part) || !part.filePath) {
      setStatus("Wordパーツのファイルが見つかりません");
      showBubble("Wordパーツを開けませんでした", "error");
      return false;
    }

    try {
      await openOfficePartFile(part);
      setStatus("Wordパーツを開きました");
      return true;
    } catch (error) {
      console.error("Failed to open Word part.", error);
      setStatus("Wordパーツを開けませんでした");
      showBubble("Wordパーツを開けませんでした", "error");
      return false;
    }
  };

  const copyOfficePartContent = async (partToCopy?: Part): Promise<void> => {
    const part = partToCopy ?? selectedPart;

    if (!isDocxPart(part) || !part.filePath) {
      setStatus("Wordパーツを開けませんでした");
      showBubble("Wordパーツを開けませんでした", "error");
      return;
    }

    try {
      await invoke("copy_office_part_content", { filePath: part.filePath });
      await markOfficePartUsed(part);
      setStatus("Wordパーツをコピーしました");
      showCopiedAction(partToCopy ? `part:${partToCopy.id}` : "part-preview");
    } catch (copyError) {
      console.error("Failed to copy Word part content.", copyError);

      try {
        await openOfficePartFile(part);
        setStatus(OFFICE_PART_AUTO_COPY_FALLBACK_MESSAGE);
        showBubble(OFFICE_PART_AUTO_COPY_FALLBACK_MESSAGE, "warning");
      } catch (openError) {
        console.error("Failed to open Word part after copy failure.", openError);
        setStatus("Wordパーツを開けませんでした");
        showBubble("Wordパーツを開けませんでした", "error");
      }
    }
  };

  const copyPartBody = async (partToCopy?: Part): Promise<void> => {
    const partToMarkUsed = partToCopy ?? selectedPart;

    if (isDocxPart(partToMarkUsed)) {
      await copyOfficePartContent(partToMarkUsed);
      return;
    }

    try {
      await clipboardAdapter.writeText(partToCopy?.body ?? draft.body);

      if (partToMarkUsed) {
        const usedPart = markPartUsed(partToMarkUsed);
        await repository.save(usedPart);
        await refreshParts();
      }

      setStatus("本文をコピーしました");
      showCopiedAction(partToCopy ? `part:${partToCopy.id}` : "part-preview");
    } catch (error) {
      console.error("Failed to copy part body.", error);
      setStatus("コピーに失敗しました");
    }
  };

  const refreshCommentSets = async (nextSelectedId?: string | null) => {
    const nextCommentSets = await commentsRepository.listSets();
    setCommentSets(nextCommentSets);

    if (nextSelectedId === null) {
      setSelectedCommentSetId(DEFAULT_COMMENT_SET_ID);
      setDuplicateTargetCommentSetId(DEFAULT_COMMENT_SET_ID);
      return;
    }

    if (nextSelectedId && nextCommentSets.some((commentSet) => commentSet.id === nextSelectedId)) {
      setSelectedCommentSetId(nextSelectedId);
    }

    setDuplicateTargetCommentSetId((current) =>
      nextCommentSets.some((commentSet) => commentSet.id === current) ? current : DEFAULT_COMMENT_SET_ID
    );
  };

  const startNewCommentSet = () => {
    setCommentSetDraftId(null);
    setCommentSetDraftName("");
    setIsEditingCommentSet(true);
    setIsBulkAddingComments(false);
    setBulkCommentText("");
    setBulkCommentStatus("");
    setStatus("コメントセットを作成中");
  };

  const startRenameCommentSet = () => {
    const selectedSet = commentSets.find((commentSet) => commentSet.id === selectedCommentSetId);

    if (!selectedSet) {
      return;
    }

    setCommentSetDraftId(selectedSet.id);
    setCommentSetDraftName(selectedSet.name);
    setIsEditingCommentSet(true);
    setIsBulkAddingComments(false);
    setBulkCommentText("");
    setBulkCommentStatus("");
    setStatus("コメントセット名を編集中");
  };

  const saveCommentSet = async () => {
    const name = commentSetDraftName.trim();

    if (!name) {
      setStatus("コメントセット名を入力してください");
      return;
    }

    const savedAt = new Date().toISOString();
    const commentSet: CommentSet = commentSetDraftId
      ? {
          ...(commentSets.find((candidate) => candidate.id === commentSetDraftId) ?? {
            id: commentSetDraftId,
            createdAt: savedAt,
            lastUsedAt: null
          }),
          name,
          updatedAt: savedAt
        }
      : {
          id: createCommentSetId(),
          name,
          createdAt: savedAt,
          updatedAt: savedAt,
          lastUsedAt: null
        };

    try {
      await commentsRepository.saveSet(commentSet);
      await refreshCommentSets(commentSet.id);
      setCommentSetDraftId(null);
      setCommentSetDraftName("");
      setIsEditingCommentSet(false);
      setStatus("コメントセットを保存しました");
    } catch (error) {
      console.error("Failed to save comment set.", error);
      setStatus("コメントセットの保存に失敗しました");
    }
  };

  const deleteCommentSet = async () => {
    if (selectedCommentSetId === DEFAULT_COMMENT_SET_ID) {
      return;
    }

    try {
      await commentsRepository.deleteSet(selectedCommentSetId);
      await refreshCommentSets(DEFAULT_COMMENT_SET_ID);
      await refreshComments(null);
      setCommentDraft(emptyCommentDraft());
      setEditingCommentId(null);
      setIsEditingComment(false);
      setIsBulkAddingComments(false);
      setBulkCommentText("");
      setBulkCommentStatus("");
      setStatus("コメントセットを削除しました");
    } catch (error) {
      console.error("Failed to delete comment set.", error);
      setStatus("コメントセットの削除に失敗しました");
    }
  };

  const saveComment = async () => {
    const normalizedBody = commentDraft.body.trim();

    if (normalizedBody.length === 0) {
      setStatus("コメント本文を入力してください");
      return;
    }

    const savedAt = new Date().toISOString();
    const comment: CommentItem | null = editingCommentId
      ? editingComment
        ? {
            ...editingComment,
            title: getCommentTitleFromBody(normalizedBody),
            body: commentDraft.body,
            category: "",
            tags: [],
            isFavorite: commentDraft.isFavorite,
            updatedAt: savedAt
          }
        : null
      : {
          id: createCommentId(),
          commentSetId: selectedCommentSetId,
          title: getCommentTitleFromBody(normalizedBody),
          body: commentDraft.body,
          category: "",
          tags: [],
          isFavorite: commentDraft.isFavorite,
          createdAt: savedAt,
          updatedAt: savedAt,
          lastUsedAt: null
        };

    if (!comment) {
      setStatus("選択したコメントが見つかりません");
      return;
    }

    try {
      await commentsRepository.save(comment);
      await refreshComments(comment.id);
      setCommentDraft(draftFromComment(comment));
      setEditingCommentId(null);
      setIsEditingComment(false);
      setStatus("コメントを保存しました");
    } catch (error) {
      console.error("Failed to save comment.", error);
      setStatus("コメントの保存に失敗しました");
    }
  };

  const saveBulkComments = async () => {
    const bodies = getBulkCommentBodies(bulkCommentText);

    if (bodies.length === 0) {
      setBulkCommentStatus("追加するコメントがありません");
      setStatus("追加するコメントがありません");
      return;
    }

    const savedAt = new Date().toISOString();
    const newComments: CommentItem[] = bodies.map((body) => ({
      id: createCommentId(),
      commentSetId: selectedCommentSetId,
      title: getCommentTitleFromBody(body),
      body,
      category: "",
      tags: [],
      isFavorite: false,
      createdAt: savedAt,
      updatedAt: savedAt,
      lastUsedAt: null
    }));
    const lastComment = newComments[newComments.length - 1];

    if (!lastComment) {
      setBulkCommentStatus("追加するコメントがありません");
      setStatus("追加するコメントがありません");
      return;
    }

    try {
      for (const comment of newComments) {
        await commentsRepository.save(comment);
      }

      await refreshComments(lastComment.id);
      setCommentDraft(draftFromComment(lastComment));
      setEditingCommentId(null);
      setIsEditingComment(false);
      setIsBulkAddingComments(false);
      setBulkCommentText("");
      setBulkCommentStatus(`${newComments.length}件のコメントを追加しました`);
      setStatus(`${newComments.length}件のコメントを追加しました`);
    } catch (error) {
      console.error("Failed to bulk add comments.", error);
      setBulkCommentStatus("コメント一括追加に失敗しました");
      setStatus("コメント一括追加に失敗しました");
    }
  };

  const deleteComment = async () => {
    if (!editingComment) {
      return;
    }

    try {
      await commentsRepository.delete(editingComment.id);
      await refreshComments(null);
      setCommentDraft(emptyCommentDraft());
      setEditingCommentId(null);
      setIsEditingComment(false);
      setStatus("コメントを削除しました");
    } catch (error) {
      console.error("Failed to delete comment.", error);
      setStatus("コメントの削除に失敗しました");
    }
  };

  const copyCommentBody = async (comment: CommentItem) => {
    if (comment.body.trim().length === 0) {
      return;
    }

    try {
      await clipboardAdapter.writeText(comment.body);
      await commentsRepository.markCopied(comment.id);
      await refreshComments(comment.id);
      setStatus("コメントをコピーしました");
      showCopiedAction(`comment:${comment.id}`);
    } catch (error) {
      console.error("Failed to copy comment body.", error);
      setStatus("コメントのコピーに失敗しました");
    }
  };

  const duplicateCommentToSet = async (comment: CommentItem) => {
    if (
      duplicateTargetCommentSetId === comment.commentSetId ||
      !commentSets.some((commentSet) => commentSet.id === duplicateTargetCommentSetId)
    ) {
      return;
    }

    const savedAt = new Date().toISOString();
    const duplicatedComment: CommentItem = {
      ...comment,
      id: createCommentId(),
      commentSetId: duplicateTargetCommentSetId,
      createdAt: savedAt,
      updatedAt: savedAt,
      lastUsedAt: null
    };

    try {
      await commentsRepository.save(duplicatedComment);
      await refreshComments(selectedCommentId);
      setStatus("コメントを複製しました");
    } catch (error) {
      console.error("Failed to duplicate comment.", error);
      setStatus("コメントの複製に失敗しました");
    }
  };

  const setCommentDuplicateMode = (isEnabled: boolean) => {
    if (isEnabled) {
      setDuplicateTargetCommentSetId(getDefaultDuplicateTargetCommentSetId(commentSets, selectedCommentSetId));
      setIsBulkAddingComments(false);
      setBulkCommentText("");
    }

    setIsCommentDuplicateMode(isEnabled);
  };

  const copyImage = async (image: ImageAsset) => {
    if (isCopyingImageRef.current) {
      return;
    }

    isCopyingImageRef.current = true;
    setIsCopyingImage(true);
    setStatus("画像をコピー中");

    try {
      await imageRepository.copyImageToClipboard(image.filePath);
      setStatus("画像をコピーしました");
      showCopiedAction("image-preview");
    } catch (error) {
      console.error("Failed to copy image.", error);
      setStatus("画像のコピーに失敗しました");
    } finally {
      isCopyingImageRef.current = false;
      setIsCopyingImage(false);
    }
  };

  const copySelectedImage = async () => {
    if (!selectedImage) {
      return;
    }

    await copyImage(selectedImage);
  };

  const copyDocumentReference = async (document: DocumentAsset) => {
    const matchingText = documentTexts.find(
      (documentText) => normalizePathForLookup(documentText.filePath) === normalizePathForLookup(document.filePath)
    );
    const textToCopy =
      isDocxDocument(document) && matchingText?.status === "ready" && matchingText.extractedText.trim().length > 0
        ? matchingText.extractedText
        : document.filePath;

    try {
      await clipboardAdapter.writeText(textToCopy);
      setStatus(isDocxDocument(document) && matchingText?.status === "ready" ? "docx本文をコピーしました" : "文書パスをコピーしました");
      setDocumentError("");
      showCopiedAction("document-preview");
    } catch (error) {
      console.error("Failed to copy document reference.", error);
      setDocumentError("コピーに失敗しました");
      setStatus("コピーに失敗しました");
    }
  };

  const copyDocxImage = async (image: DocxImageAsset) => {
    if (!selectedDocument || isCopyingDocxImageId) {
      return;
    }

    setIsCopyingDocxImageId(image.id);
    setDocxImageError("");
    setStatus("docx内画像をコピー中");

    try {
      await documentRepository.copyDocxImageToClipboard(selectedDocument.filePath, image.mediaPath);
      setStatus("docx内画像をコピーしました");
      showCopiedAction(`docx-image:${image.id}`);
    } catch (error) {
      console.error("Failed to copy docx image.", error);
      setDocxImageError("docx内画像コピーに失敗しました");
      setStatus("docx内画像コピーに失敗しました");
    } finally {
      setIsCopyingDocxImageId(null);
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

  const refreshAgentArtifacts = async (chatId: string): Promise<AgentArtifact[]> => {
    const [nextArtifacts, nextArtifactImages] = await Promise.all([
      agentArtifactsRepository.listByChat(chatId),
      loadAgentArtifactImagesSafely()
    ]);
    setAgentArtifacts(nextArtifacts);
    setAgentArtifactImages(nextArtifactImages);
    return nextArtifacts;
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
    void saveAgentThreadSafely(nextThread);
    setAgentError("");
    setAgentStatus("考え中");
    setIsAgentSending(true);
    setIsAgentWorkPanelExpanded(true);

    try {
      if (requiresManualImageEditWarning(userInput)) {
        setAgentWorkState({
          summary: "処理を停止しました",
          status: "blocked",
          steps: [
            { id: "received", label: "添付ファイルを受け取りました", status: pendingAgentAttachment ? "done" : "pending" },
            { id: "blocked", label: "手動確認が必要な画像編集を検出しました", status: "error" }
          ]
        });
        const warningThread = addAgentMessage(nextThread, {
          id: createMessageId(),
          role: "assistant",
          content: MANUAL_IMAGE_EDIT_WARNING,
          now: new Date().toISOString()
        });
        const threadWithWarning = updateAgentThreadAnswer(warningThread, {
          answerDraft: MANUAL_IMAGE_EDIT_WARNING,
          now: new Date().toISOString()
        });
        setAgentThreads((current) =>
          current.map((thread) => (thread.id === threadWithWarning.id ? threadWithWarning : thread))
        );
        await saveAgentThreadSafely(threadWithWarning);
        setAgentStatus("手動確認が必要な処理を停止しました");
        setAgentInput("");
        setPendingAgentAttachment(null);
        return;
      }

      if (requiresOutOfPlanProcessingWarning(userInput)) {
        setAgentWorkState({
          summary: "処理を停止しました",
          status: "blocked",
          steps: [
            { id: "received", label: "添付ファイルを受け取りました", status: pendingAgentAttachment ? "done" : "pending" },
            { id: "blocked", label: "月額課金外の可能性がある処理を検出しました", status: "error" }
          ]
        });
        const warningThread = addAgentMessage(nextThread, {
          id: createMessageId(),
          role: "assistant",
          content: OUT_OF_PLAN_PROCESSING_WARNING,
          now: new Date().toISOString()
        });
        const threadWithWarning = updateAgentThreadAnswer(warningThread, {
          answerDraft: OUT_OF_PLAN_PROCESSING_WARNING,
          now: new Date().toISOString()
        });
        setAgentThreads((current) =>
          current.map((thread) => (thread.id === threadWithWarning.id ? threadWithWarning : thread))
        );
        await saveAgentThreadSafely(threadWithWarning);
        setAgentStatus("月額課金外の可能性がある処理を停止しました");
        setAgentInput("");
        setPendingAgentAttachment(null);
        return;
      }

      if (isImageAttachmentDraft(pendingAgentAttachment) && requestsLocalImageProcessing(userInput)) {
        setAgentWorkProgress("作業中: 添付画像を確認しています", "running", "received", []);
        setAgentWorkProgress("作業中: 作業フォルダを準備しています", "running", "copied", ["received"]);
        setAgentWorkProgress("作業中: 画像を処理しています", "running", "processing", ["received", "copied", "started"]);
        const artifact = await agentArtifactsRepository.createImageArtifact({
          id: createAgentArtifactId(),
          chatId: nextThread.id,
          sourceFilePath: pendingAgentAttachment.filePath,
          parentArtifactId: pendingAgentAttachment.parentArtifactId,
          prompt: userInput,
          createdAt: new Date().toISOString()
        });
        setAgentWorkProgress("作業中: プレビューを作成しています", "running", "preview", [
          "received",
          "copied",
          "started",
          "processing",
          "saved"
        ]);
        await refreshAgentArtifacts(nextThread.id);
        const response = [
          "生成画像を保存しました。",
          `ファイル: ${artifact.outputFilePath}`,
          pendingAgentAttachment.parentArtifactId
            ? "この画像をさらに修正した生成物として記録しました。"
            : "元画像から生成した画像として記録しました。"
        ].join("\n");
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
        await saveAgentThreadSafely(threadWithAnswer);
        setAgentWorkProgress("✓ 完了 生成画像を保存しました", "done", null, [
          "received",
          "copied",
          "started",
          "processing",
          "saved",
          "preview",
          "done"
        ]);
        setAgentStatus("生成画像を保存しました");
        setAgentInput("");
        setPendingAgentAttachment(null);
        return;
      }

      const prompt = composeAgentPrompt({
        profileInstructions: loadAgentProfileInstructions(),
        materialSetInstructions: selectedMaterialSet?.agentInstructions ?? "",
        conversationMessages: activeAgentThread.messages,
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
      await saveAgentThreadSafely(threadWithAnswer);
      setAgentStatus("応答しました");
    } catch (error) {
      console.error("Failed to create AGENT response.", error);
      setAgentError(getUserFacingErrorMessage(error, "AGENT応答に失敗しました"));
      setAgentStatus("");
      setAgentWorkProgress("エラーが発生しました", "error", null, ["received"]);
    } finally {
      isAgentSendingRef.current = false;
      setIsAgentSending(false);
    }
  };

  const changeAgentAdapterKind = (kind: AgentAdapterKind) => {
    setAgentAdapterKind(kind);
    saveAgentAdapterKind(kind);
    void appStorage.saveAgentAdapterKind(kind);
    setAgentError("");
    setAgentStatus(kind === "codex" ? "Codex接続を選択しました" : "mock接続を選択しました");
  };

  const changeAgentReasoningEffort = (effort: AgentReasoningEffort) => {
    setAgentReasoningEffort(effort);
    saveAgentReasoningEffort(effort);
    void appStorage.saveAgentReasoningEffort(effort);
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

  const runAppDiagnostics = async (): Promise<void> => {
    if (isAppDiagnosticsRunning) {
      return;
    }

    setIsAppDiagnosticsRunning(true);
    setAppDiagnosticsError("");

    try {
      const diagnostics = await invoke<unknown>("get_app_diagnostics");

      if (!isAppDiagnostics(diagnostics)) {
        throw new Error("App diagnostics response is not valid.");
      }

      setAppDiagnostics(diagnostics);
    } catch (error) {
      console.error("Failed to get app diagnostics.", error);
      setAppDiagnosticsError("データ保存先を確認できませんでした");
    } finally {
      setIsAppDiagnosticsRunning(false);
    }
  };

  const openAppDataDir = async (): Promise<void> => {
    setAppDiagnosticsError("");

    try {
      await invoke("open_app_data_dir");
    } catch (error) {
      console.error("Failed to open app data dir.", error);
      setAppDiagnosticsError("データ保存先を開けませんでした");
    }
  };

  const updateActiveAgentThread = (updater: (thread: AgentThread) => AgentThread) => {
    if (!activeAgentThread) {
      return;
    }

    const nextThread = updater(activeAgentThread);
    setAgentThreads((current) => current.map((thread) => (thread.id === nextThread.id ? nextThread : thread)));
    void saveAgentThreadSafely(nextThread);
  };

  const createNewAgentThread = () => {
    const now = new Date().toISOString();
    const thread = createAgentThread({
      id: createAgentThreadId(),
      materialSetId: selectedMaterialSetId,
      title: "新しいチャット",
      now
    });
    setAgentThreads((current) => [...current, thread]);
    void saveAgentThreadSafely(thread);
    setActiveAgentThreadId(thread.id);
    setEditingAgentThreadId(thread.id);
    setAgentThreadTitleDraft(thread.title);
    setIsAgentThreadMenuOpen(false);
    setAgentInput("");
    setPendingAgentAttachment(null);
    setAgentArtifacts([]);
    setAgentWorkState(INITIAL_AGENT_WORK_STATE);
    setAgentStatus("チャット名を入力");
    setAgentError("");
  };

  const commitAgentThreadTitle = () => {
    if (!editingAgentThreadId) {
      return;
    }

    setAgentThreads((current) => {
      const nextThreads = current.map((thread) =>
        thread.id === editingAgentThreadId
          ? renameAgentThread(thread, {
              title: agentThreadTitleDraft,
              now: new Date().toISOString()
            })
          : thread
      );
      const renamedThread = nextThreads.find((thread) => thread.id === editingAgentThreadId);

      if (renamedThread) {
        void saveAgentThreadSafely(renamedThread);
      }

      return nextThreads;
    });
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

  const deleteAgentThreadById = (threadId: string) => {
    if (!agentThreads.some((thread) => thread.id === threadId)) {
      setIsAgentThreadMenuOpen(false);
      return;
    }

    const confirmed = window.confirm("このチャットを削除します。会話ログは復元できません。");

    if (!confirmed) {
      return;
    }

    const result = deleteAgentThread(agentThreads, threadId);
    const replacementThread =
      result.threads.length === 0 ? createDefaultAgentThread(selectedMaterialSetId, new Date().toISOString()) : null;
    const nextThreads = replacementThread ? [replacementThread] : result.threads;
    const nextActiveThreadId =
      threadId === activeAgentThreadId
        ? result.nextActiveThreadId ?? replacementThread?.id ?? nextThreads[0]?.id ?? getDefaultAgentThreadId(selectedMaterialSetId)
        : activeAgentThreadId;

    setAgentThreads(nextThreads);
    setActiveAgentThreadId(nextActiveThreadId);
    setAgentInput("");
    setPendingAgentAttachment(null);
    setAgentArtifacts([]);
    setAgentWorkState(INITIAL_AGENT_WORK_STATE);
    setIsAgentThreadMenuOpen(false);
    setAgentStatus("チャットを削除しました");
    void (async () => {
      try {
        await agentThreadsRepository.delete(threadId);
        if (replacementThread) {
          await saveAgentThreadSafely(replacementThread);
        }
      } catch (error) {
        console.error("Failed to delete AGENT chat.", error);
        setAgentError("チャットを削除できませんでした");
      }
    })();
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

  const getRootSourceFilePathForArtifact = (artifact: AgentArtifact): string => {
    let currentArtifact: AgentArtifact | undefined = artifact;

    while (currentArtifact?.parentArtifactId) {
      const parentArtifact = agentArtifacts.find((candidate) => candidate.id === currentArtifact?.parentArtifactId);

      if (!parentArtifact) {
        break;
      }

      currentArtifact = parentArtifact;
    }

    return currentArtifact?.sourceFilePath ?? artifact.sourceFilePath ?? artifact.outputFilePath;
  };

  const reviseAgentArtifact = (artifact: AgentArtifact): void => {
    sendFileReferenceToAgent(
      "image",
      getFileNameFromPath(artifact.outputFilePath),
      artifact.outputFilePath,
      artifact.id,
      getRootSourceFilePathForArtifact(artifact)
    );
  };

  const restartFromAgentArtifactSource = (artifact: AgentArtifact): void => {
    const rootSourceFilePath = getRootSourceFilePathForArtifact(artifact);
    sendFileReferenceToAgent("image", getFileNameFromPath(rootSourceFilePath), rootSourceFilePath, null, rootSourceFilePath);
  };

  const adoptAgentArtifact = (artifact: AgentArtifact): void => {
    setAgentStatus(`採用しました: ${getFileNameFromPath(artifact.outputFilePath)}`);
  };

  const discardAgentArtifact = async (artifact: AgentArtifact): Promise<void> => {
    const confirmed = window.confirm("この生成画像を表示から外します。生成画像ファイルは削除しません。");

    if (!confirmed || !activeAgentThread) {
      return;
    }

    try {
      await agentArtifactsRepository.discard(artifact.id, false);
      await refreshAgentArtifacts(activeAgentThread.id);
      setAgentStatus("生成画像を破棄しました");
    } catch (error) {
      console.error("Failed to discard AGENT artifact.", error);
      setAgentError("生成画像を破棄できませんでした");
    }
  };

  const openAgentArtifactFolder = async (artifact: AgentArtifact): Promise<void> => {
    try {
      await agentArtifactsRepository.openFolder(artifact.outputFilePath);
      setAgentStatus("生成画像フォルダを開きました");
    } catch (error) {
      console.error("Failed to open AGENT artifact folder.", error);
      setAgentError("生成画像フォルダを開けませんでした");
    }
  };

  const handleAppKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented) {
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

  const togglePartFavorite = async (part: Part | null | undefined): Promise<void> => {
    if (!part) {
      return;
    }

    try {
      const nextPart = {
        ...part,
        isFavorite: !part.isFavorite
      };
      await repository.save(nextPart);
      await refreshParts(nextPart.id);
      setStatus(nextPart.isFavorite ? "お気に入りに追加しました" : "お気に入りを解除しました");
    } catch (error) {
      console.error("Failed to toggle favorite part.", error);
      setStatus("お気に入り更新に失敗しました");
    }
  };

  const toggleFavorite = async () => {
    await togglePartFavorite(selectedPart);
  };

  const previewActions = (
    <>
      {searchTarget === "images" ? (
        <>
          <IconButton
            disabled={!selectedImage}
            icon={<Bot size={14} />}
            iconOnly
            label="AGENTへ送る"
            onClick={() => {
              if (selectedImage) {
                sendImageToAgent(selectedImage);
              }
            }}
          />
          <IconButton
            disabled={!selectedImage || isCopyingImage}
            icon={copiedActionId === "image-preview" ? <Check size={14} /> : <Copy size={14} />}
            iconOnly
            label={isCopyingImage ? "コピー中" : copiedActionId === "image-preview" ? "コピーしました" : "コピー"}
            onClick={copySelectedImage}
            variant="primary"
          />
        </>
      ) : searchTarget === "documents" ? (
        <>
          <IconButton
            disabled={!selectedDocument}
            icon={<Bot size={14} />}
            iconOnly
            label="AGENTへ送る"
            onClick={() => {
              if (selectedDocument) {
                sendDocumentToAgent(selectedDocument);
              }
            }}
          />
          <IconButton
            disabled={!selectedDocument}
            icon={copiedActionId === "document-preview" ? <Check size={14} /> : <Copy size={14} />}
            iconOnly
            label={copiedActionId === "document-preview" ? "コピーしました" : "コピー"}
            onClick={() => {
              if (selectedDocument) {
                void copyDocumentReference(selectedDocument);
              }
            }}
          />
          <IconButton
            disabled={!selectedDocument || isOpeningDocument}
            icon={<ExternalLink size={14} />}
            iconOnly
            label={isOpeningDocument ? "起動中" : "外部で開く"}
            onClick={openSelectedDocument}
            variant="primary"
          />
        </>
      ) : (
        <>
          {!isDocxPart(selectedPart) ? (
            <IconButton
              disabled={!selectedPart}
              icon={copiedActionId === "part-preview" ? <Check size={14} /> : <Copy size={14} />}
              iconOnly
              label={copiedActionId === "part-preview" ? "コピーしました" : "本文をコピー"}
              onClick={() => {
                void copyPartBody();
              }}
              variant="primary"
            />
          ) : null}
        </>
      )}
      <button
        aria-controls="preview-body"
        aria-expanded={!isPreviewCollapsed}
        aria-label={isPreviewCollapsed ? "プレビューを開く" : "プレビューを閉じる"}
        className="button previewToggleButton"
        onClick={() => setIsPreviewCollapsed((current) => !current)}
        title={isPreviewCollapsed ? "プレビューを開く" : "プレビューを閉じる"}
        type="button"
      >
        {isPreviewCollapsed ? <ChevronLeft size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
      </button>
    </>
  );
  const activeBrowseFolders = searchTarget === "documents" ? documentBrowseFolders : imageBrowseFolders;
  const activeSelectedBrowseFolderPath =
    searchTarget === "documents" ? selectedDocumentBrowseFolderPath : selectedImageBrowseFolderPath;
  const activeSelectedBrowseFolderName = getSelectedBrowseFolderName(
    activeBrowseFolders,
    activeSelectedBrowseFolderPath
  );
  const activeBrowseFolderPaths: Array<string | null> = [null, ...activeBrowseFolders.map((folder) => folder.path)];
  const activeBrowseFolderIndex = activeBrowseFolderPaths.findIndex(
    (folderPath) => folderPath === activeSelectedBrowseFolderPath
  );
  const normalizedActiveBrowseFolderIndex = activeBrowseFolderIndex >= 0 ? activeBrowseFolderIndex : 0;
  const canSelectPreviousBrowseFolder = normalizedActiveBrowseFolderIndex > 0;
  const canSelectNextBrowseFolder = normalizedActiveBrowseFolderIndex < activeBrowseFolderPaths.length - 1;
  const activeBrowseTotal =
    searchTarget === "documents"
      ? documentSearchMatches.length
      : searchTarget === "images"
        ? imageSearchMatches.length
        : 0;
  const activeBrowseDisplayed =
    searchTarget === "documents"
      ? documentSearchResults.length
      : searchTarget === "images"
        ? imageSearchResults.length
        : 0;
  const selectBrowseFolder = (folderPath: string | null) => {
    if (searchTarget === "documents") {
      setSelectedDocumentBrowseFolderPath(folderPath);
      return;
    }

    if (searchTarget === "images") {
      setSelectedImageBrowseFolderPath(folderPath);
    }
  };
  const selectAdjacentBrowseFolder = (direction: "previous" | "next") => {
    const nextIndex =
      direction === "previous"
        ? Math.max(0, normalizedActiveBrowseFolderIndex - 1)
        : Math.min(activeBrowseFolderPaths.length - 1, normalizedActiveBrowseFolderIndex + 1);

    selectBrowseFolder(activeBrowseFolderPaths[nextIndex] ?? null);
  };

  useEffect(() => {
    if (searchTarget !== "images" && searchTarget !== "documents") {
      return;
    }

    selectedBrowseFolderButtonRef.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [activeSelectedBrowseFolderPath, searchTarget]);
  const materialSetControls = (
    <>
      <div className="materialSetBar">
        <label className="materialSetSelectLabel">
          <span>教材セット</span>
          <select
            aria-label="教材セット"
            className="materialSetSelect"
            value={selectedMaterialSetId}
            onChange={(event) => {
              void selectMaterialSet(event.target.value);
            }}
          >
            <option value={ALL_MATERIAL_SETS_ID}>すべて</option>
            {materialSets.map((materialSet) => (
              <option key={materialSet.id} value={materialSet.id}>
                {materialSet.name}
              </option>
            ))}
          </select>
        </label>
        <div className="materialSetActions">
          <IconButton icon={<Plus size={14} />} label="教材セット追加" onClick={createMaterialSet} />
          <IconButton
            disabled={!selectedMaterialSet}
            icon={<Edit3 size={14} />}
            label="教材セット編集"
            onClick={() => {
              if (selectedMaterialSet) {
                openMaterialSetEditor(selectedMaterialSet);
              }
            }}
          />
          <IconButton
            disabled={!selectedMaterialSet}
            icon={<Trash2 size={14} />}
            label="教材セット削除"
            onClick={deleteSelectedMaterialSet}
            variant="danger"
          />
        </div>
      </div>
      {isMaterialSetEditorOpen && selectedMaterialSet ? (
        <div className="materialSetEditor">
          <label>
            教材セット名
            <input
              aria-label="教材セット名"
              value={materialSetDraft.name}
              onChange={(event) => setMaterialSetDraft((current) => ({ ...current, name: event.target.value }))}
            />
          </label>
          <label>
            説明
            <input
              aria-label="教材セット説明"
              value={materialSetDraft.description}
              onChange={(event) =>
                setMaterialSetDraft((current) => ({ ...current, description: event.target.value }))
              }
            />
          </label>
          <label className="wide">
            AGENT初期指示
            <textarea
              aria-label="教材セットAGENT指示"
              rows={3}
              value={materialSetDraft.agentInstructions}
              onChange={(event) =>
                setMaterialSetDraft((current) => ({ ...current, agentInstructions: event.target.value }))
              }
            />
          </label>
          <div className="materialFolderEditorRow wide">
            <span>教材フォルダ</span>
            <IconButton icon={<FolderPlus size={14} />} iconOnly label="教材フォルダ指定" onClick={addMaterialFolder} />
            <p>{selectedMaterialSetFolderSummary}</p>
          </div>
          <div className="buttonRow compact">
            <IconButton icon={<Save size={14} />} label="教材セット保存" onClick={saveMaterialSet} variant="primary" />
            <IconButton icon={<X size={14} />} label="教材セット編集を閉じる" onClick={() => setIsMaterialSetEditorOpen(false)} />
          </div>
        </div>
      ) : null}
    </>
  );

  return (
    <main className={`appShell ${appMode === "comments" ? "commentModeShell" : ""}`} onKeyDown={handleAppKeyDown}>
      {bubbleMessage ? <StatusBubble key={bubbleMessage.id} bubble={bubbleMessage} /> : null}
      <div className="modeSwitcher" aria-label="表示モード">
        <button
          aria-label="コメント"
          aria-pressed={appMode === "comments"}
          className={`modeTab ${appMode === "comments" ? "active" : ""}`}
          onClick={() => setAppMode("comments")}
          title="コメント"
          type="button"
        >
          <MessageSquare size={16} aria-hidden="true" />
        </button>
        <button
          aria-label="ローカル検索"
          aria-pressed={appMode === "local"}
          className={`modeTab ${appMode === "local" ? "active" : ""}`}
          onClick={() => setAppMode("local")}
          title="ローカル検索"
          type="button"
        >
          <Search size={16} aria-hidden="true" />
        </button>
        <button
          aria-label="AGENT"
          aria-pressed={appMode === "agent"}
          className={`modeTab ${appMode === "agent" ? "active" : ""}`}
          onClick={() => setAppMode("agent")}
          title="AGENT"
          type="button"
        >
          <Bot size={16} aria-hidden="true" />
        </button>
      </div>
      {appMode !== "comments" ? materialSetControls : null}

      {appMode === "comments" ? (
        <CommentsPanel
          comments={commentSearchResults}
          commentSetDraftName={commentSetDraftName}
          commentSets={commentSets}
          bulkCommentStatus={bulkCommentStatus}
          bulkCommentText={bulkCommentText}
          copiedActionId={copiedActionId}
          draft={commentDraft}
          duplicateTargetCommentSetId={duplicateTargetCommentSetId}
          duplicateTargetCommentSets={duplicateTargetCommentSets}
          emptyMessage="このコメントセットにコメントはありません"
          isBulkAdding={isBulkAddingComments}
          isDuplicateMode={isCommentDuplicateMode}
          isEditing={isEditingComment}
          isEditingCommentSet={isEditingCommentSet}
          canDeleteComment={Boolean(editingComment)}
          onBulkCommentTextChange={setBulkCommentText}
          onCancel={closeCommentEditor}
          onCancelBulkAdd={closeBulkAddComments}
          onCancelCommentSet={() => {
            setCommentSetDraftId(null);
            setCommentSetDraftName("");
            setIsEditingCommentSet(false);
          }}
          onCopy={(comment) => {
            void copyCommentBody(comment);
          }}
          onDelete={() => {
            void deleteComment();
          }}
          onDeleteCommentSet={() => {
            void deleteCommentSet();
          }}
          onDuplicate={(comment) => {
            void duplicateCommentToSet(comment);
          }}
          onDuplicateModeChange={setCommentDuplicateMode}
          onDraftChange={setCommentDraft}
          onEdit={editComment}
          onNew={startNewComment}
          onQueryChange={setCommentQuery}
          onSave={() => {
            void saveComment();
          }}
          onSaveBulkAdd={() => {
            void saveBulkComments();
          }}
          onSaveCommentSet={() => {
            void saveCommentSet();
          }}
          onSelect={selectComment}
          onSelectedCommentSetChange={(commentSetId) => {
            setSelectedCommentSetId(commentSetId);
            setSelectedCommentId(null);
            setEditingCommentId(null);
            setCommentDraft(emptyCommentDraft());
            setIsEditingComment(false);
            setIsBulkAddingComments(false);
            setBulkCommentText("");
            setBulkCommentStatus("");
          }}
          onStartBulkAdd={startBulkAddComments}
          onStartNewCommentSet={startNewCommentSet}
          onStartRenameCommentSet={startRenameCommentSet}
          onCommentSetDraftNameChange={setCommentSetDraftName}
          onDuplicateTargetCommentSetChange={setDuplicateTargetCommentSetId}
          query={commentQuery}
          selectedCommentId={selectedCommentId}
          selectedCommentSetId={selectedCommentSetId}
        />
      ) : appMode === "agent" ? (
        <AgentPanel
          activeThreadId={activeAgentThread?.id ?? activeAgentThreadId}
          adapterKind={agentAdapterKind}
          appDiagnostics={appDiagnostics}
          appDiagnosticsError={appDiagnosticsError}
          answer={activeAgentThread?.answerDraft ?? ""}
          editingThreadId={editingAgentThreadId}
          error={agentError}
          artifacts={agentArtifacts}
          getArtifactPreviewUrl={(artifact) => imageRepository.imagePathToPreviewUrl(artifact.outputFilePath)}
          input={agentInput}
          inputRef={agentInputRef}
          isAdapterSelectEnabled={isAgentAdapterSelectEnabled}
          isAppDiagnosticsRunning={isAppDiagnosticsRunning}
          isDiagnosticsRunning={isAgentDiagnosticsRunning}
          isThreadMenuOpen={isAgentThreadMenuOpen}
          isSending={isAgentSending}
          isWorkPanelExpanded={isAgentWorkPanelExpanded}
          onAdapterKindChange={changeAgentAdapterKind}
          onAdoptArtifact={adoptAgentArtifact}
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
          onDeleteThread={deleteAgentThreadById}
          onDiscardArtifact={(artifact) => {
            void discardAgentArtifact(artifact);
          }}
          onInputChange={setAgentInput}
          onOpenArtifactFolder={(artifact) => {
            void openAgentArtifactFolder(artifact);
          }}
          onRenameThread={startRenamingActiveAgentThread}
          onReasoningEffortChange={changeAgentReasoningEffort}
          onGetAppDiagnostics={runAppDiagnostics}
          onOpenAppDataDir={openAppDataDir}
          onRestartFromArtifactSource={restartFromAgentArtifactSource}
          onReviseArtifact={reviseAgentArtifact}
          onRunDiagnostics={runAgentDiagnostics}
          onSend={sendAgentPrompt}
          onToggleWorkPanel={() => setIsAgentWorkPanelExpanded((current) => !current)}
          onThreadMenuToggle={() => setIsAgentThreadMenuOpen((current) => !current)}
          onThreadSelect={(threadId) => {
            setActiveAgentThreadId(threadId);
            setAgentInput("");
            setPendingAgentAttachment(null);
            setAgentError("");
            setAgentStatus("準備完了");
            setIsAgentThreadMenuOpen(false);
          }}
          onThreadTitleDraftChange={setAgentThreadTitleDraft}
          status={agentStatus}
          threadTitleDraft={agentThreadTitleDraft}
          threads={agentThreads}
          workState={agentWorkState}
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
                  changeSearchTarget(event.target.value);
                }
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
                  ? "タイトル、本文、docx"
                  : searchTarget === "documents"
                    ? "ファイル名、フォルダ、拡張子、更新日、docx本文"
                    : "ファイル名、フォルダ、拡張子"
              }
            />
          </label>
          <div className="searchActions">
            {searchTarget !== "parts" ? (
              <div className="assetSortControl">
                <button
                  aria-expanded={isAssetSortMenuOpen}
                  aria-haspopup="menu"
                  aria-label="並び順"
                  className="button iconOnlyButton assetSortButton"
                  onClick={() => setIsAssetSortMenuOpen((isOpen) => !isOpen)}
                  type="button"
                >
                  <ChevronDown size={14} aria-hidden="true" />
                </button>
                {isAssetSortMenuOpen ? (
                  <div className="assetSortMenu" role="menu">
                    {ASSET_SORT_OPTIONS.map((option) => {
                      const isSelected = option.value === assetSortMode;

                      return (
                        <button
                          className={isSelected ? "selected" : ""}
                          key={option.value}
                          onClick={() => changeAssetSortMode(option.value)}
                          role="menuitemradio"
                          aria-checked={isSelected}
                          type="button"
                        >
                          <span className="assetSortCheck">
                            {isSelected ? <Check size={13} aria-hidden="true" /> : null}
                          </span>
                          <span>{option.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            ) : null}
            {searchTarget === "parts" ? (
              <>
                <IconButton icon={<FilePlus2 size={14} />} iconOnly label="Wordパーツ追加" onClick={() => void createWordPart()} />
                <IconButton icon={<Plus size={14} />} iconOnly label="パーツ追加" onClick={startNewPart} />
              </>
            ) : searchTarget === "documents" ? (
              <>
                <IconButton
                  disabled={visibleDocumentFolderCount === 0 || isReloadingDocuments}
                  icon={<RefreshCw size={14} />}
                  iconOnly
                  label={isReloadingDocuments ? "再読込中" : "再読込"}
                  onClick={reloadDocuments}
                />
                <IconButton icon={<FolderPlus size={14} />} iconOnly label="教材フォルダ" onClick={addMaterialFolder} />
              </>
            ) : (
              <>
                <IconButton
                  disabled={visibleImageFolderCount === 0 || isReloadingImages}
                  icon={<RefreshCw size={14} />}
                  iconOnly
                  label={isReloadingImages ? "再読込中" : "再読込"}
                  onClick={reloadImages}
                />
                <IconButton icon={<FolderPlus size={14} />} iconOnly label="教材フォルダ" onClick={addMaterialFolder} />
              </>
            )}
          </div>
        </div>
        {searchTarget !== "parts" ? (
          <div className="folderBrowse" aria-label="フォルダ一覧">
            <div className="folderBrowseHeader">
              <span>選択中: {activeSelectedBrowseFolderName}</span>
            </div>
            <div className="folderBrowseControls">
              <IconButton
                className="folderStepButton"
                disabled={!canSelectPreviousBrowseFolder}
                icon={<ChevronLeft size={14} />}
                iconOnly
                label="前のフォルダ"
                onClick={() => selectAdjacentBrowseFolder("previous")}
              />
              <div className="folderChipList">
                <button
                  aria-pressed={activeSelectedBrowseFolderPath === null}
                  className={`folderChip ${activeSelectedBrowseFolderPath === null ? "selected" : ""}`}
                  onClick={() => selectBrowseFolder(null)}
                  ref={activeSelectedBrowseFolderPath === null ? selectedBrowseFolderButtonRef : null}
                  type="button"
                >
                  <span>すべてのフォルダ</span>
                </button>
                {activeBrowseFolders.map((folder) => (
                  <button
                    aria-label={`フォルダ: ${folder.name}`}
                    aria-pressed={folder.path === activeSelectedBrowseFolderPath}
                    className={`folderChip ${folder.path === activeSelectedBrowseFolderPath ? "selected" : ""}`}
                    key={folder.path}
                    onClick={() => selectBrowseFolder(folder.path)}
                    ref={folder.path === activeSelectedBrowseFolderPath ? selectedBrowseFolderButtonRef : null}
                    title={folder.path}
                    type="button"
                  >
                    <span>{folder.name}</span>
                    <span>{folder.fileCount}</span>
                  </button>
                ))}
              </div>
              <IconButton
                className="folderStepButton"
                disabled={!canSelectNextBrowseFolder}
                icon={<ChevronRight size={14} />}
                iconOnly
                label="次のフォルダ"
                onClick={() => selectAdjacentBrowseFolder("next")}
              />
            </div>
          </div>
        ) : null}
        <div className="resultList">
          {searchTarget === "parts"
            ? searchResults.map((part) => {
                const copyActionId = `part:${part.id}`;
                const isWordPart = isDocxPart(part);
                const isCopied = copiedActionId === copyActionId;
                const partSummary =
                  isWordPart && selectedPart?.id === part.id && officePartPreviewText.trim().length > 0
                    ? officePartPreviewText
                    : isWordPart
                      ? getOfficePartFileName(part)
                      : part.body;
                const favoriteLabel = part.isFavorite ? "お気に入りから外す" : "お気に入りに追加";

                return (
                  <div
                    className={`resultRow partResultRow ${part.id === selectedId ? "selected" : ""}`}
                    key={part.id}
                  >
                    {isWordPart ? (
                      <button
                        aria-label={favoriteLabel}
                        className={`starButton partResultFavorite ${part.isFavorite ? "active" : ""}`}
                        onClick={() => {
                          void togglePartFavorite(part);
                        }}
                        title={favoriteLabel}
                        type="button"
                      >
                        {part.isFavorite ? "★" : "☆"}
                      </button>
                    ) : null}
                    <IconButton
                      className="partResultCopy"
                      icon={isCopied ? <Check size={14} /> : <Copy size={14} />}
                      iconOnly
                      label={isCopied ? "コピーしました" : isWordPart ? `内容をコピー: ${part.title}` : `本文をコピー: ${part.title}`}
                      onClick={() => {
                        void copyPartBody(part);
                      }}
                    />
                    <button
                      aria-label={`候補: ${part.title}`}
                      className="partResultSelect"
                      onClick={() => selectSearchResult(part)}
                      type="button"
                    >
                      <span className="resultMain">
                        <strong>
                          {part.isFavorite && !isWordPart ? <span className="resultFavorite" aria-hidden="true">★ </span> : null}
                          <HighlightedText text={part.title} query={query} />
                          {isWordPart ? <span className="partKindBadge">Word</span> : null}
                        </strong>
                        <span>
                          <HighlightedText text={partSummary} query={query} />
                        </span>
                      </span>
                    </button>
                    {isWordPart ? (
                      <div className="partResultActions">
                        <IconButton
                          icon={<Edit3 size={14} />}
                          iconOnly
                          label="リネーム"
                          onClick={() => startRenamePart(part)}
                        />
                        <IconButton
                          icon={<FileText size={14} />}
                          iconOnly
                          label="Wordファイルを編集"
                          onClick={() => {
                            void openOfficePart(part);
                          }}
                        />
                      </div>
                    ) : null}
                  </div>
                );
              })
            : searchTarget === "documents"
              ? documentSearchResults.map((document) => (
                  <button
                    aria-label={`文書候補: ${document.fileName}`}
                    className={`resultRow documentResultRow ${document.filePath === selectedDocumentPath ? "selected" : ""}`}
                    key={document.id}
                    onClick={() => selectDocumentResult(document)}
                    ref={document.filePath === selectedDocumentPath ? selectedDocumentResultRef : null}
                    type="button"
                  >
                    <span className="resultMain">
                      <strong>
                        <HighlightedText text={document.fileName} query={query} />
                      </strong>
                      <span>
                        <HighlightedText text={document.parentFolderName || "フォルダなし"} query={query} />
                      </span>
                    </span>
                    <span className="resultTags">
                      <HighlightedText text={`${document.extension} / ${formatDate(document.modifiedAt)}`} query={query} />
                    </span>
                    {document.textSnippet ? (
                      <span className="resultSnippet">
                        <HighlightedText text={document.textSnippet} query={query} />
                      </span>
                    ) : null}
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
                    <strong>
                      <HighlightedText text={image.fileName} query={query} />
                    </strong>
                    <span>
                      <HighlightedText text={getImageParentFolderDisplayName(image)} query={query} />
                    </span>
                  </span>
                  <span className="resultTags">
                    <HighlightedText
                      text={`${image.extension} / ${new Date(image.modifiedAt).toLocaleDateString("ja-JP")}`}
                      query={query}
                    />
                  </span>
                </button>
              ))}
          {searchTarget === "parts" && searchResults.length === 0 ? (
            <p className="emptyText">候補はありません。検索語を短くするか、教材セットを切り替えるか、新規作成してください。</p>
          ) : null}
          {searchTarget === "images" && imageError ? <p className="errorText listMessage">{imageError}</p> : null}
          {searchTarget === "documents" && visibleDocumentFolderCount === 0 ? (
            <p className="emptyText">
              {isAllMaterialSetsSelected ? "教材フォルダを追加してください。" : "この教材セットに教材フォルダを追加するか、教材セットを切り替えてください。"}
            </p>
          ) : null}
          {searchTarget === "documents" && isDocumentIndexEmpty ? (
            <p className="emptyText">候補はまだ索引されていません。再読込してください。</p>
          ) : null}
          {searchTarget === "documents" &&
          visibleDocumentFolderCount > 0 &&
          !isDocumentIndexEmpty &&
          query.trim().length > 0 &&
          documentSearchResults.length === 0 &&
          hasVisibleUnindexedDocx ? (
            <p className="emptyText">docx本文はまだ索引されていません。再読込してください。</p>
          ) : null}
          {searchTarget === "documents" &&
          visibleDocumentFolderCount > 0 &&
          !isDocumentIndexEmpty &&
          !(query.trim().length > 0 && documentSearchResults.length === 0 && hasVisibleUnindexedDocx) &&
          documentSearchResults.length === 0 ? (
            <p className="emptyText">
              文書候補はありません。検索語を短くするか、教材セットを切り替えるか、再読込してください。
            </p>
          ) : null}
          {searchTarget === "images" && visibleImageFolderCount === 0 ? (
            <p className="emptyText">
              {isAllMaterialSetsSelected ? "教材フォルダを追加してください。" : "この教材セットに教材フォルダを追加するか、教材セットを切り替えてください。"}
            </p>
          ) : null}
          {searchTarget === "images" && isImageIndexEmpty ? (
            <p className="emptyText">候補はまだ索引されていません。再読込してください。</p>
          ) : null}
          {searchTarget === "images" && visibleImageFolderCount > 0 && !isImageIndexEmpty && imageSearchResults.length === 0 ? (
            <p className="emptyText">
              画像候補はありません。検索語を短くするか、教材セットを切り替えるか、再読込してください。
            </p>
          ) : null}
          {searchTarget !== "parts" && activeBrowseTotal > 0 ? (
            <div className="browsePager">
              {activeBrowseDisplayed < activeBrowseTotal ? (
                <button
                  className="button"
                  onClick={() => setBrowseResultLimit((current) => current + BROWSE_PAGE_SIZE)}
                  type="button"
                >
                  さらに表示
                </button>
              ) : null}
              <span>
                {activeBrowseTotal}件中{activeBrowseDisplayed}件を表示
              </span>
            </div>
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
                  <p className="bodyPreview">教材フォルダを追加して、候補から画像を選択してください。</p>
                )}
              </div>
            ) : searchTarget === "documents" ? (
              <div className="resultPreview documentPreviewPanel">
                {selectedDocument ? (
                  <>
                    <div className="previewHeader">
                      <div>
                        <h3>
                          <HighlightedText text={selectedDocument.fileName} query={query} />
                        </h3>
                        <div className="metadataLine">
                          <span>
                            <HighlightedText text={selectedDocument.parentFolderName || "フォルダなし"} query={query} />
                          </span>
                          <span>
                            <HighlightedText text={selectedDocument.extension} query={query} />
                          </span>
                          <span>
                            <HighlightedText text={formatDate(selectedDocument.modifiedAt)} query={query} />
                          </span>
                        </div>
                      </div>
                    </div>
                    <p className={isDocxDocument(selectedDocument) ? "bodyPreview docxBodyPreview" : "bodyPreview"}>
                      <HighlightedText
                        text={
                          isDocxDocument(selectedDocument)
                            ? getDocxBodyPreview(selectedDocumentText)
                            : (selectedDocumentSearchResult?.textSnippet ?? getDocumentPreviewMessage(selectedDocument))
                        }
                        query={query}
                      />
                    </p>
                    {isDocxDocument(selectedDocument) ? (
                      <>
                        <div className="documentStatusLine">
                          <span>{getDocxBodyStatusLabel(selectedDocumentText)}</span>
                        </div>
                        <div className="docxImagesPanel">
                          <div className="docxImagesHeader">
                            <strong>docx内画像</strong>
                            <span>
                              {isLoadingDocxImages
                                ? "確認中"
                                : docxImageError
                                  ? "抽出失敗"
                                  : docxImages.length > 0
                                    ? `${docxImages.length}件`
                                    : "なし"}
                            </span>
                          </div>
                          {docxImageError ? <p className="errorText">{docxImageError}</p> : null}
                          {!isLoadingDocxImages && !docxImageError && docxImages.length === 0 ? (
                            <p className="emptyText docxImagesEmpty">docx内画像なし</p>
                          ) : null}
                          {docxImages.length > 0 ? (
                            <div className="docxImageList">
                              {docxImages.map((image) => (
                                <div className="docxImageItem" key={image.id}>
                                  <img
                                    alt={image.fileName}
                                    src={documentRepository.documentImagePathToPreviewUrl(image.previewFilePath)}
                                  />
                                  <span>{image.fileName}</span>
                                  <IconButton
                                    disabled={isCopyingDocxImageId !== null}
                                    icon={copiedActionId === `docx-image:${image.id}` ? <Check size={14} /> : <Copy size={14} />}
                                    iconOnly
                                    label={
                                      isCopyingDocxImageId === image.id
                                        ? "画像コピー中"
                                        : copiedActionId === `docx-image:${image.id}`
                                          ? "コピーしました"
                                        : `画像をコピー: ${image.fileName}`
                                    }
                                    onClick={() => {
                                      void copyDocxImage(image);
                                    }}
                                  />
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      </>
                    ) : null}
                    {documentError ? <p className="errorText">{documentError}</p> : null}
                  </>
                ) : (
                  <>
                    <p className="bodyPreview">教材フォルダを追加して、PDFまたはdocxを選択してください。</p>
                    {documentError ? <p className="errorText">{documentError}</p> : null}
                  </>
                )}
              </div>
            ) : !isEditing ? (
              <div className="resultPreview">
                <div className="previewHeader">
                  <div>
                    <h3>
                      <HighlightedText text={draft.title || "パーツ未選択"} query={query} />
                    </h3>
                  </div>
                  {!isDocxPart(selectedPart) ? (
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
                        iconOnly
                        label="編集"
                        onClick={startEditSelectedPart}
                      />
                    </div>
                  ) : null}
                </div>
                {isDocxPart(selectedPart) ? (
                  <div className="bodyPreview officePartPreview">
                    {isLoadingOfficePartPreview ? (
                      <p className="emptyText">プレビュー読込中</p>
                    ) : officePartPreviewText.trim().length > 0 ? (
                      <p>
                        <HighlightedText text={officePartPreviewText} query={query} />
                      </p>
                    ) : (
                      <p>{getOfficePartFileName(selectedPart)}</p>
                    )}
                  </div>
                ) : (
                  <p className="bodyPreview">
                    <HighlightedText text={draft.body || "候補からパーツを選択するか、新規作成してください。"} query={query} />
                  </p>
                )}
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
                  {isDocxPart(editingPart) ? (
                    <div className="wide officePartEditNotice">
                      <span>Wordパーツ</span>
                      <span>本文はWordで編集します。タイトルだけ保存できます。</span>
                    </div>
                  ) : (
                    <label className="wide">
                      本文
                      <textarea
                        value={draft.body}
                        onChange={(event) => setDraft((current) => ({ ...current, body: event.target.value }))}
                        rows={4}
                      />
                    </label>
                  )}
                </div>
                <div className="buttonRow compact">
                  <IconButton icon={<Save size={14} />} iconOnly label="保存" onClick={savePart} variant="primary" />
                  <IconButton
                    disabled={isCreatingPart || !editingPart}
                    icon={<Trash2 size={14} />}
                    iconOnly
                    label="削除"
                    onClick={deletePart}
                    variant="danger"
                  />
                  <IconButton icon={<X size={14} />} iconOnly label="閉じる" onClick={closePartEditor} />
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
