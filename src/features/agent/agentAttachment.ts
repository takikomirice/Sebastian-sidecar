export type AgentAttachmentKind = "image" | "document";

export type AgentAttachmentDraft = {
  kind: AgentAttachmentKind;
  fileName: string;
  filePath: string;
  rootSourceFilePath: string;
  parentArtifactId: string | null;
};

const getAttachmentLabel = (kind: AgentAttachmentKind): string => (kind === "image" ? "添付画像" : "添付文書");

export const createAgentAttachmentInput = (attachment: AgentAttachmentDraft): string =>
  [
    `${getAttachmentLabel(attachment.kind)}: ${attachment.fileName}`,
    attachment.filePath,
    "",
    "ここに指示を書く"
  ].join("\n");

export const isImageAttachmentDraft = (
  attachment: AgentAttachmentDraft | null
): attachment is AgentAttachmentDraft & { kind: "image" } => attachment?.kind === "image";
