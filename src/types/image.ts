export type ImageAsset = {
  id: string;
  fileName: string;
  filePath: string;
  parentPath: string;
  parentFolderName: string;
  extension: string;
  modifiedAt: string;
  kind: "image";
};

export type ImageFolder = {
  id: string;
  path: string;
  addedAt: string;
};
