import type { Part } from "../../types/part";

export const sampleParts: Part[] = [
  {
    id: "sample-question-intro",
    kind: "text",
    title: "導入の問い",
    category: "問い",
    tags: ["導入", "汎用"],
    body: "この単元で扱う出来事は、当時の人々の生活にどのような変化をもたらしたのだろうか。",
    createdAt: "2026-06-11T00:00:00.000Z",
    updatedAt: "2026-06-11T00:00:00.000Z"
  },
  {
    id: "sample-answer-example",
    kind: "text",
    title: "解答例の書き出し",
    category: "解答例",
    tags: ["記述", "型"],
    body: "解答例: まず資料から読み取れる事実を示し、そのうえで理由を説明する。",
    createdAt: "2026-06-11T00:01:00.000Z",
    updatedAt: "2026-06-11T00:01:00.000Z"
  }
];
