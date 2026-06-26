export type PartKind = "text" | "docx";

export type Part = {
  id: string;
  kind: PartKind;
  title: string;
  category: string;
  tags: string[];
  body: string;
  filePath?: string;
  createdAt: string;
  updatedAt: string;
  lastUsedAt?: string;
  useCount?: number;
  isFavorite?: boolean;
};

export type PartDraft = Pick<Part, "title" | "category" | "tags" | "body">;
