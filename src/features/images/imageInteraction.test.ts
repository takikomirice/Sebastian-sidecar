import { describe, expect, it } from "vitest";
import type { ImageAsset } from "../../types/image";
import {
  getAdjacentImagePath,
  getVisibleImageSelectionPath,
  isImageCopyShortcut
} from "./imageInteraction";

const sampleImage = (overrides: Partial<ImageAsset> = {}): ImageAsset => ({
  id: "C:\\Images\\photo.jpg",
  fileName: "photo.jpg",
  filePath: "C:\\Images\\photo.jpg",
  parentPath: "C:\\Images",
  parentFolderName: "Images",
  extension: ".jpg",
  modifiedAt: "2026-06-12T00:00:00.000Z",
  kind: "image",
  ...overrides
});

describe("imageInteraction", () => {
  it("moves to the next image path", () => {
    const images = [sampleImage({ filePath: "a" }), sampleImage({ filePath: "b" }), sampleImage({ filePath: "c" })];

    expect(getAdjacentImagePath(images, "b", "next")).toBe("c");
  });

  it("moves to the previous image path", () => {
    const images = [sampleImage({ filePath: "a" }), sampleImage({ filePath: "b" }), sampleImage({ filePath: "c" })];

    expect(getAdjacentImagePath(images, "b", "previous")).toBe("a");
  });

  it("keeps the current edge image selected", () => {
    const images = [sampleImage({ filePath: "a" }), sampleImage({ filePath: "b" })];

    expect(getAdjacentImagePath(images, "a", "previous")).toBe("a");
    expect(getAdjacentImagePath(images, "b", "next")).toBe("b");
  });

  it("selects the first image when there is no current selection", () => {
    const images = [sampleImage({ filePath: "a" }), sampleImage({ filePath: "b" })];

    expect(getAdjacentImagePath(images, null, "next")).toBe("a");
  });

  it("keeps the current selection when it is visible in the current image results", () => {
    const images = [sampleImage({ filePath: "a" }), sampleImage({ filePath: "b" })];

    expect(getVisibleImageSelectionPath(images, "b")).toBe("b");
  });

  it("selects the first visible image when the current selection is outside the current image results", () => {
    const images = [sampleImage({ filePath: "a" }), sampleImage({ filePath: "b" })];

    expect(getVisibleImageSelectionPath(images, "outside")).toBe("a");
  });

  it("clears the image selection when there are no visible image results", () => {
    expect(getVisibleImageSelectionPath([], "a")).toBeNull();
  });

  it("detects Ctrl+C and Command+C image copy shortcuts", () => {
    expect(isImageCopyShortcut({ key: "c", ctrlKey: true, metaKey: false, target: null })).toBe(true);
    expect(isImageCopyShortcut({ key: "C", ctrlKey: false, metaKey: true, target: null })).toBe(true);
  });

  it("does not treat copied selected text inside an input as an image copy shortcut", () => {
    const input = document.createElement("input");
    input.value = "query";
    input.setSelectionRange(0, 2);

    expect(isImageCopyShortcut({ key: "c", ctrlKey: true, metaKey: false, target: input })).toBe(false);
  });
});
