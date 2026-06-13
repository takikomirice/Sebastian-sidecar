export type SearchTarget = "images" | "documents" | "parts";

export type SearchTargetOption = {
  value: SearchTarget;
  label: string;
};

export const SEARCH_TARGET_OPTIONS: readonly SearchTargetOption[] = [
  { value: "images", label: "画像" },
  { value: "documents", label: "文書" },
  { value: "parts", label: "パーツ" }
];

export const DEFAULT_SEARCH_TARGET: SearchTarget = "images";

export const isSearchTarget = (value: string): value is SearchTarget =>
  SEARCH_TARGET_OPTIONS.some((option) => option.value === value);
