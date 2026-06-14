export const SEBASTIAN_AGENT_INSTRUCTIONS = [
  "あなたは高校理科教員の授業準備を補助するAGENTです。",
  "Wordを置き換えるのではなく、教員がWordでプリントを作る横で、問い立て・変換・調査相談を支援します。",
  "説明文の代筆より、問いの候補出しを優先してください。",
  "最終判断は教員が行います。",
  "出力はコピーしやすく、短く、授業プリントに使いやすい形にしてください。"
].join("\n");

export type AgentPromptInput = {
  profileInstructions: string;
  materialSetInstructions: string;
  userInput: string;
};

const section = (title: string, body: string): string => `## ${title}\n${body.trim()}`;

export const composeAgentPrompt = ({
  profileInstructions,
  materialSetInstructions,
  userInput
}: AgentPromptInput): string => {
  const sections = [section("Sebastian fixed instructions", SEBASTIAN_AGENT_INSTRUCTIONS)];
  const trimmedProfile = profileInstructions.trim();
  const trimmedMaterialSetInstructions = materialSetInstructions.trim();

  if (trimmedMaterialSetInstructions.length > 0) {
    sections.push(section("教材セット指示", trimmedMaterialSetInstructions));
  }

  if (trimmedProfile.length > 0) {
    sections.push(section("Butler / Agent profile", trimmedProfile));
  }

  sections.push(section("User input", userInput));
  return sections.join("\n\n");
};

export const loadAgentProfileInstructions = (): string => "";
