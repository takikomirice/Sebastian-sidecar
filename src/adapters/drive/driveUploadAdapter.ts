export type DriveUploadAdapter = {
  uploadFile: (name: string, data: Blob) => Promise<void>;
};
