export type ScreenshotAdapter = {
  captureActiveWindow: () => Promise<Blob>;
};
