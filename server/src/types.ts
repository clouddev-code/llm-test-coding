import type {ThinkingLevel} from '@google/genai';

export type Provider = 'vertex' | 'gemini' | 'bedrock';

export type Language = 'python' | 'typescript' | 'java';

export interface TargetConfig {
  id: string;
  label: string;
  provider: Provider;
  model: string;
  /** Gemini targets only. Thinking tokens count against the output token
   * budget. */
  thinkingLevel?: ThinkingLevel;
  /** Overrides the default MAX_TOKENS, e.g. for high thinking levels that
   * would otherwise spend the whole budget on thoughts. */
  maxTokens?: number;
}

export interface CodingRequest {
  language: Language;
  instruction: string;
  /** Existing code to fix / refactor / extend. Optional. */
  sourceCode?: string;
}

export interface UsageInfo {
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens: number;
  cacheReadInputTokens: number;
}

export interface CodingResult {
  targetId: string;
  label: string;
  provider: Provider;
  model: string;
  ok: boolean;
  code: string;
  latencyMs: number;
  usage?: UsageInfo;
  error?: string;
}

export interface JudgeCandidate {
  targetId: string;
  code: string;
}

export interface JudgeEvaluation {
  targetId: string;
  label: string;
  correctness: number;
  readability: number;
  idiomatic: number;
  robustness: number;
  comment: string;
}

export interface JudgeResult {
  judgeTargetId: string;
  evaluations: JudgeEvaluation[];
  overallVerdict: string;
}
