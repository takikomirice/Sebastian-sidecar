import { describe, expect, it } from "vitest";
import type { ImageAsset } from "../../types/image";
import { getImageSearchResults, matchesImageQuery } from "./imageSearch";

const sampleImage = (overrides: Partial<ImageAsset> = {}): ImageAsset => ({
  id: "C:\\Materials\\Maps\\edo-map.JPG",
  fileName: "edo-map.JPG",
  filePath: "C:\\Materials\\Maps\\edo-map.JPG",
  parentPath: "C:\\Materials\\Maps",
  parentFolderName: "Maps",
  extension: ".jpg",
  modifiedAt: "2026-06-10T00:00:00.000Z",
  kind: "image",
  ...overrides
});

describe("imageSearch", () => {
  it("matches a file name case-insensitively", () => {
    expect(matchesImageQuery(sampleImage(), "EDO")).toBe(true);
  });

  it("matches a parent folder name", () => {
    expect(matchesImageQuery(sampleImage(), "maps")).toBe(true);
  });

  it("matches an extension with or without the leading dot", () => {
    expect(matchesImageQuery(sampleImage(), "jpg")).toBe(true);
    expect(matchesImageQuery(sampleImage(), ".jpg")).toBe(true);
  });

  it("matches every image when the query is empty", () => {
    expect(matchesImageQuery(sampleImage(), "   ")).toBe(true);
  });

  it("does not match an unrelated query", () => {
    expect(matchesImageQuery(sampleImage(), "worksheet")).toBe(false);
  });

  it("returns up to twenty matching images sorted by natural name order by default", () => {
    const images = Array.from({ length: 22 }, (_, index) =>
      sampleImage({
        id: `image-${index}`,
        fileName: `map-${index}.png`,
        filePath: `C:\\Materials\\Maps\\map-${index}.png`,
        extension: ".png",
        modifiedAt: `2026-06-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`
      })
    );

    expect(getImageSearchResults(images, "map")).toHaveLength(20);
    expect(getImageSearchResults(images, "map").map((image) => image.id).slice(0, 3)).toEqual([
      "image-0",
      "image-1",
      "image-2"
    ]);
  });

  it("uses the requested image sort mode", () => {
    const images = Array.from({ length: 22 }, (_, index) =>
      sampleImage({
        id: `image-${index}`,
        fileName: `map-${index}.png`,
        filePath: `C:\\Materials\\Maps\\map-${index}.png`,
        extension: ".png",
        modifiedAt: `2026-06-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`
      })
    );

    expect(getImageSearchResults(images, "map", "modifiedDesc").map((image) => image.id).slice(0, 3)).toEqual([
      "image-21",
      "image-20",
      "image-19"
    ]);
  });

  it("filters images by file name, folder, and extension", () => {
    const images = [
      sampleImage({ id: "name", fileName: "meiji-chart.webp", extension: ".webp" }),
      sampleImage({ id: "folder", parentFolderName: "Geography", extension: ".png" }),
      sampleImage({ id: "extension", fileName: "timeline.gif", extension: ".gif" }),
      sampleImage({ id: "unmatched", fileName: "worksheet.pdf", extension: ".pdf" })
    ];

    expect(getImageSearchResults(images, "meiji").map((image) => image.id)).toEqual(["name"]);
    expect(getImageSearchResults(images, "geography").map((image) => image.id)).toEqual(["folder"]);
    expect(getImageSearchResults(images, "gif").map((image) => image.id)).toEqual(["extension"]);
  });

  it("matches all query terms across image metadata", () => {
    const images = [
      sampleImage({
        id: "matched",
        fileName: "細胞-cycle.jpg",
        parentFolderName: "分裂",
        parentPath: "C:\\Materials\\分裂"
      }),
      sampleImage({
        id: "missing-term",
        fileName: "細胞-observation.jpg",
        parentFolderName: "観察",
        parentPath: "C:\\Materials\\観察"
      })
    ];

    expect(getImageSearchResults(images, "細胞 分裂").map((image) => image.id)).toEqual(["matched"]);
  });

  it("matches all query terms split across file name and folder name", () => {
    const images = [
      sampleImage({
        id: "matched",
        fileName: "cell-cycle.jpg",
        parentFolderName: "Biology",
        parentPath: "C:\\Materials\\Biology"
      }),
      sampleImage({
        id: "unmatched",
        fileName: "cell-cycle.jpg",
        parentFolderName: "Chemistry",
        parentPath: "C:\\Materials\\Chemistry"
      })
    ];

    expect(getImageSearchResults(images, "cell biology").map((image) => image.id)).toEqual(["matched"]);
  });

  it("keeps extension matching inside multi-word image searches", () => {
    const images = [
      sampleImage({ id: "matched", fileName: "細胞分裂.jpg", extension: ".jpg" }),
      sampleImage({ id: "wrong-extension", fileName: "細胞分裂.png", extension: ".png" })
    ];

    expect(getImageSearchResults(images, "細胞 jpg").map((image) => image.id)).toEqual(["matched"]);
    expect(getImageSearchResults(images, "細胞 .jpg").map((image) => image.id)).toEqual(["matched"]);
  });
});
