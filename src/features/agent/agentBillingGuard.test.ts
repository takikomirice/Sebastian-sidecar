import { describe, expect, it } from "vitest";
import {
  requestsLocalImageProcessing,
  requiresManualImageEditWarning,
  requiresOutOfPlanProcessingWarning
} from "./agentBillingGuard";

describe("agentBillingGuard", () => {
  it("allows local Pillow/OpenCV-like image processing keywords without billing warning", () => {
    expect(requestsLocalImageProcessing("輪郭をはっきりさせて白黒化してください")).toBe(true);
    expect(requiresOutOfPlanProcessingWarning("輪郭をはっきりさせて白黒化してください")).toBe(false);
  });

  it("blocks external or generative image processing before Sebastian auto execution", () => {
    expect(requiresOutOfPlanProcessingWarning("生成AIで背景を自然補完して描き足してください")).toBe(true);
  });

  it("blocks text erasing and partial removal before local image processing starts", () => {
    expect(requiresManualImageEditWarning("画像内の文字消しをしてください")).toBe(true);
    expect(requestsLocalImageProcessing("画像内の文字消しをしてください")).toBe(false);
    expect(requiresOutOfPlanProcessingWarning("部分消去して")).toBe(false);
  });
});
