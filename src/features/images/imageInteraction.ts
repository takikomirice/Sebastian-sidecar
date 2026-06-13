import type { ImageAsset } from "../../types/image";

export const getAdjacentImagePath = (
  images: ImageAsset[],
  currentPath: string | null,
  direction: "next" | "previous"
): string | null => {
  if (images.length === 0) {
    return null;
  }

  if (!currentPath) {
    return images[0].filePath;
  }

  const currentIndex = images.findIndex((image) => image.filePath === currentPath);

  if (currentIndex < 0) {
    return images[0].filePath;
  }

  const offset = direction === "next" ? 1 : -1;
  const nextIndex = Math.min(Math.max(currentIndex + offset, 0), images.length - 1);
  return images[nextIndex].filePath;
};

export const getVisibleImageSelectionPath = (images: ImageAsset[], currentPath: string | null): string | null => {
  if (images.length === 0) {
    return null;
  }

  if (currentPath && images.some((image) => image.filePath === currentPath)) {
    return currentPath;
  }

  return images[0].filePath;
};

type ImageCopyShortcutEvent = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  target: EventTarget | null;
};

const hasSelectedInputText = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
    return false;
  }

  return target.selectionStart !== null && target.selectionEnd !== null && target.selectionStart !== target.selectionEnd;
};

export const isImageCopyShortcut = (event: ImageCopyShortcutEvent): boolean =>
  (event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase("ja-JP") === "c" && !hasSelectedInputText(event.target);
