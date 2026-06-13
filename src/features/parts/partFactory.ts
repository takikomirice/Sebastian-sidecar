import type { Part, PartDraft } from "../../types/part";

export const emptyPartDraft = (): PartDraft => ({
  title: "",
  category: "",
  tags: [],
  body: ""
});

export const createPart = (draft: PartDraft, now = new Date()): Part => {
  const timestamp = now.toISOString();

  return {
    id: crypto.randomUUID(),
    ...draft,
    createdAt: timestamp,
    updatedAt: timestamp
  };
};

export const updatePart = (part: Part, draft: PartDraft, now = new Date()): Part => ({
  ...part,
  ...draft,
  updatedAt: now.toISOString()
});

export const tagsFromInput = (value: string): string[] =>
  value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
