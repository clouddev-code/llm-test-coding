import type {CodingRequest, Language} from './types';

export const LANGUAGES: Language[] = ['python', 'typescript', 'java'];

const BASE_INSTRUCTION = `
あなたは熟練したソフトウェアエンジニアです。指示に従ってコードを書いてください。

## 出力ルール（厳守）
- 出力はコードブロック1つだけにしてください。コードブロックの外には何も書かないでください。
- 「承知しました」などの前置き、説明、感想は一切書かないでください。
- 補足が必要な場合は、コード中のコメントとして簡潔に書いてください。
- 指示で求められていない限り、外部ライブラリには依存しないでください（標準ライブラリのみ）。
- 単一ファイルで完結させてください。
`.trim();

const LANGUAGE_INSTRUCTIONS: Record<Language, string> = {
  python: `
言語: Python 3.12 以降。
型ヒントを付け、PEP 8 に沿って書いてください。
コードブロックは \`\`\`python で開始してください。
`.trim(),
  typescript: `
言語: TypeScript 5.x（strict モード、Node.js 22 で実行する想定）。
any は使わず、適切な型を定義してください。
コードブロックは \`\`\`typescript で開始してください。
`.trim(),
  java: `
言語: Java 21。
必要に応じて record / sealed interface / switch パターンマッチングなどのモダンな機能を使ってください。
public クラスは1つにまとめ、main メソッドがある場合はそのクラスに含めてください。
コードブロックは \`\`\`java で開始してください。
`.trim(),
};

export function buildSystemPrompt(language: Language): string {
  return `${BASE_INSTRUCTION}\n\n## 言語\n${LANGUAGE_INSTRUCTIONS[language]}`;
}

export function buildUserMessage(req: CodingRequest): string {
  if (req.sourceCode && req.sourceCode.trim()) {
    return `## 指示\n${req.instruction}\n\n## 既存コード\n\`\`\`${req.language}\n${req.sourceCode}\n\`\`\``;
  }
  return req.instruction;
}

/**
 * Models are told to answer with a single fenced block; strip the fence so the
 * UI and the judge see bare code. The match is greedy (first opening fence to
 * last closing fence) so fences inside the code itself survive. An unclosed
 * fence (output cut off at max tokens) only loses its opening line, and text
 * without any fence is returned as-is.
 */
export function extractCode(text: string): string {
  const closed = text.match(/```[\w+-]*\n([\s\S]*)\n```/);
  if (closed) return closed[1].trim();
  return text.replace(/^\s*```[\w+-]*\n/, '').trim();
}
