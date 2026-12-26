export type Provider = 'vertex' | 'gemini' | 'bedrock';

export type Language = 'python' | 'typescript' | 'java';

export interface TargetInfo {
  id: string;
  label: string;
  provider: Provider;
  model: string;
}

export interface TargetsResponse {
  targets: TargetInfo[];
  judgeTargetId: string;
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

export interface CompareResponse {
  results: CodingResult[];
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
