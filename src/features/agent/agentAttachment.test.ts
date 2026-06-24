import { describe, expect, it } from "vitest";
import { createAgentAttachmentInput, isImageAttachmentDraft } from "./agentAttachment";
import type { AgentAttachmentDraft } from "./agentAttachment";

describe("agentAttachment", () => {
  it("formats an image attachment as editable AGENT input without auto execution", () => {
    expect(
      createAgentAttachmentInput({
        kind: "image",
        fileName: "細胞分裂.png",
        filePath: "C:\\Materials\\images\\細胞分裂.png",
        rootSourceFilePath: "C:\\Materials\\images\\細胞分裂.png",
        parentArtifactId: null
      })
    ).toBe("添付画像: 細胞分裂.png\nC:\\Materials\\images\\細胞分裂.png\n\nここに指示を書く");
  });

  it("narrows only image attachments", () => {
    const documentAttachment: AgentAttachmentDraft = {
      kind: "document",
      fileName: "資料.pdf",
      filePath: "C:\\Materials\\docs\\資料.pdf",
      rootSourceFilePath: "C:\\Materials\\docs\\資料.pdf",
      parentArtifactId: null
    };

    expect(isImageAttachmentDraft(documentAttachment)).toBe(false);
    expect(isImageAttachmentDraft(null)).toBe(false);
  });
});
