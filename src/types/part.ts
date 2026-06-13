export type Part = {
  id: string;
  title: string;
  category: string;
  tags: string[];
  body: string;
  createdAt: string;
  updatedAt: string;
  lastUsedAt?: string;
  useCount?: number;
  isFavorite?: boolean;
};

export type PartDraft = Pick<Part, "title" | "category" | "tags" | "body">;
