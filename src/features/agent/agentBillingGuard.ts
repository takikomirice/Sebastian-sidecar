const BILLING_WARNING_KEYWORDS = [
  "openai",
  "api",
  "apiキー",
  "外部api",
  "外部サービス",
  "クラウド",
  "画像生成ai",
  "生成ai",
  "dall",
  "midjourney",
  "stable diffusion",
  "自然補完",
  "高品質な補完",
  "描き足",
  "複雑な不要物除去",
  "写真内の不要物",
  "追加インストール"
];

const LOCAL_IMAGE_PROCESSING_KEYWORDS = [
  "色調",
  "コントラスト",
  "輪郭",
  "はっきり",
  "白黒",
  "モノクロ",
  "グレースケール",
  "白背景",
  "背景透明",
  "透明化",
  "形式変換",
  "余白"
];

const MANUAL_IMAGE_EDIT_KEYWORDS = [
  "文字消し",
  "部分消去"
];

const normalizeText = (value: string): string => value.toLocaleLowerCase("ja-JP");

export const requiresOutOfPlanProcessingWarning = (prompt: string): boolean => {
  const normalizedPrompt = normalizeText(prompt);
  return BILLING_WARNING_KEYWORDS.some((keyword) => normalizedPrompt.includes(keyword));
};

export const requestsLocalImageProcessing = (prompt: string): boolean => {
  const normalizedPrompt = normalizeText(prompt);
  return LOCAL_IMAGE_PROCESSING_KEYWORDS.some((keyword) => normalizedPrompt.includes(keyword));
};

export const requiresManualImageEditWarning = (prompt: string): boolean => {
  const normalizedPrompt = normalizeText(prompt);
  return MANUAL_IMAGE_EDIT_KEYWORDS.some((keyword) => normalizedPrompt.includes(keyword));
};

export const OUT_OF_PLAN_PROCESSING_WARNING = [
  "この処理はChatGPT / Codexの月額範囲外のAPI利用または外部サービス利用が必要になる可能性があります。",
  "Sebastianからは自動実行しません。",
  "ChatGPTまたはCodexアプリ側で作業してください。"
].join("\n");

export const MANUAL_IMAGE_EDIT_WARNING = [
  "文字消し・部分消去は、画像によって品質差が大きく、外部画像編集AIや手動確認が必要になる場合があります。",
  "Sebastianからは自動実行しません。",
  "ChatGPTまたはCodexアプリ側で作業してください。"
].join("\n");
