import {getVertexClient} from './providers';
import {targetFor} from './targets';
import type {JudgeCandidate, JudgeEvaluation, JudgeResult, Language} from './types';

// Opus 5.5 always thinks, and thinking tokens share this budget with the scores.
const JUDGE_MAX_TOKENS = 16000;
const LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Opus 5.5 rejects forced tool_choice ("tool"/"any"), and structured outputs
// (output_config.format) may be blocked by the Vertex org policy
// vertexai.allowedPartnerModelFeatures. So the judge gets this single tool
// with tool_choice "auto" and is told in the prompt to call it.
const SCORES_TOOL = {
  name: 'submit_scores',
  description: '匿名化された候補コード（A, B, C...）それぞれを4つの観点で採点し、総合講評を提出する。',
  input_schema: {
    type: 'object' as const,
    properties: {
      evaluations: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            label: {type: 'string', description: '候補のラベル（A, B, C...）'},
            correctness: {
              type: 'integer',
              minimum: 1,
              maximum: 5,
              description: '指示どおりに正しく動作するか。コンパイル/実行可能性を含む（1-5）',
            },
            readability: {
              type: 'integer',
              minimum: 1,
              maximum: 5,
              description: '可読性・保守性（命名、構造、関数分割、コメントの適切さ）（1-5）',
            },
            idiomatic: {
              type: 'integer',
              minimum: 1,
              maximum: 5,
              description: 'その言語らしい書き方・ベストプラクティス・型の使い方（1-5）',
            },
            robustness: {
              type: 'integer',
              minimum: 1,
              maximum: 5,
              description: 'エッジケース・エラー処理・計算量の妥当さ（1-5）',
            },
            comment: {type: 'string', description: '短い講評（1-2文）。バグがあれば具体的に指摘する'},
          },
          required: ['label', 'correctness', 'readability', 'idiomatic', 'robustness', 'comment'],
          additionalProperties: false,
        },
      },
      overallVerdict: {
        type: 'string',
        description: '全体を通じてどの候補が優れていたか、理由とともに述べる総合講評',
      },
    },
    required: ['evaluations', 'overallVerdict'],
    additionalProperties: false,
  },
};

function buildJudgeSystemPrompt(): string {
  return `
あなたは経験豊富なシニアソフトウェアエンジニアであり、コードレビューの審査員です。
複数の候補コード（ラベルのみで匿名化されています）を、同じ指示に対する回答として比較評価してください。

各候補を次の4観点でそれぞれ1〜5点（5が最高）で採点し、短い講評を付けてください。
- correctness: 指示どおりに正しく動作するか（コンパイルエラー・実行時エラー・ロジックの誤りがないか）
- readability: 可読性・保守性（命名、構造、関数分割、コメントの適切さ）
- idiomatic: 指定言語らしい書き方・標準ライブラリの活用・型の使い方
- robustness: エッジケースやエラー処理への配慮、計算量の妥当さ

コードは実際には実行されていません。頭の中でトレースし、バグがあれば講評で具体的に指摘してください。
コードの長さそのものではなく、指示に対する品質で評価してください。

最後に、どの候補が最も優れていたか、理由とともに総合講評を書いてください。
必ず submit_scores ツールを1回だけ呼び出して結果を提出してください。文章での回答は不要です。
`.trim();
}

function buildJudgeUserMessage(
  language: Language,
  instruction: string,
  sourceCode: string | undefined,
  labeled: {label: string; code: string}[],
): string {
  const parts = [`## 言語\n${language}`, `## 指示\n${instruction}`];
  if (sourceCode && sourceCode.trim()) {
    parts.push(`## 既存コード\n\`\`\`${language}\n${sourceCode}\n\`\`\``);
  }
  parts.push('## 候補コード', ...labeled.map(c => `### 候補 ${c.label}\n\`\`\`${language}\n${c.code}\n\`\`\``));
  return parts.join('\n\n');
}

interface RawEvaluation {
  label: string;
  correctness: number;
  readability: number;
  idiomatic: number;
  robustness: number;
  comment: string;
}

export async function runJudge(
  judgeTargetId: string,
  language: Language,
  instruction: string,
  sourceCode: string | undefined,
  candidates: JudgeCandidate[],
): Promise<JudgeResult> {
  const judgeTarget = targetFor(judgeTargetId);
  if (!judgeTarget) {
    throw new Error(`Unknown judge target: ${judgeTargetId}`);
  }
  if (judgeTarget.provider !== 'vertex') {
    throw new Error(
      `Judge target "${judgeTargetId}" (${judgeTarget.model}) is not an Anthropic model — ` +
        'structured scoring uses Anthropic tool use, which this app only supports for Anthropic ' +
        'models on Vertex. Pick a different JUDGE_TARGET_ID.',
    );
  }
  if (candidates.length < 2) {
    throw new Error('At least 2 candidates are required to run the judge.');
  }

  // Anonymize before the labeled candidates ever reach the model — the judge
  // never sees provider/model identity, only shuffled labels, to reduce
  // self-preference bias (see README).
  const shuffled = shuffle(candidates);
  const labeled = shuffled.map((c, i) => ({label: LABELS[i], targetId: c.targetId, code: c.code}));
  const anonToTarget = new Map(labeled.map(l => [l.label, l.targetId]));

  const response = await getVertexClient().messages.create({
    model: judgeTarget.model,
    max_tokens: JUDGE_MAX_TOKENS,
    system: buildJudgeSystemPrompt(),
    tools: [SCORES_TOOL],
    tool_choice: {type: 'auto', disable_parallel_tool_use: true},
    // Opus 5.5 defaults to medium; reviewing code by mental tracing benefits
    // from deeper thinking.
    output_config: {effort: 'high'},
    messages: [{role: 'user', content: buildJudgeUserMessage(language, instruction, sourceCode, labeled)}],
  });

  const toolUseBlock = response.content.find(
    (block: {type: string; name?: string}) => block.type === 'tool_use' && block.name === 'submit_scores',
  ) as {input: {evaluations: RawEvaluation[]; overallVerdict: string}} | undefined;

  if (!toolUseBlock) {
    throw new Error(`Judge model did not call submit_scores (stop_reason: ${response.stop_reason}).`);
  }

  const {evaluations: rawEvaluations, overallVerdict} = toolUseBlock.input;

  const evaluations: JudgeEvaluation[] = rawEvaluations.map(e => {
    const targetId = anonToTarget.get(e.label);
    if (!targetId) {
      throw new Error(`Judge returned an unknown label: ${e.label}`);
    }
    return {
      targetId,
      label: e.label,
      correctness: e.correctness,
      readability: e.readability,
      idiomatic: e.idiomatic,
      robustness: e.robustness,
      comment: e.comment,
    };
  });

  return {judgeTargetId, evaluations, overallVerdict};
}
