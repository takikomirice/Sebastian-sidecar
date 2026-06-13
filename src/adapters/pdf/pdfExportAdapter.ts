export type PdfExportAdapter = {
  exportText: (title: string, body: string) => Promise<void>;
};
