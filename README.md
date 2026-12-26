# コーディング能力比較 — Claude Opus 5.5 vs Gemini 4 Argon / Carbon / Neon / Hydrogen vs Amazon Ergo 1.0

[llm-test-writing](../llm-test-writing)（文章能力比較アプリ）と同じ構成
（Node.js/Express + Vite/React）を流用し、文章生成の代わりに
**Python / TypeScript / Java のコーディング能力** を比較するアプリです。

同じ指示（と任意の既存コード）を Vertex AI 上の5モデルと Amazon Bedrock 上の1モデルに並行して送り、
生成コードを横並びで比較します。生成後は **Claude Opus 5.5** による
LLM-as-judge の自動採点（正確性・可読性・言語らしさ・堅牢性の4観点）も実行できます。

## 比較対象（Target）

`server/src/targets.ts` で定義しています。

| id | モデル | 備考 |
|---|---|---|
| `vertex-opus-5-5` | `claude-opus-5-5` | Anthropic Vertex SDK。判定役も兼ねる |
| `gemini-4-argon-high` | `gemini-4-argon` | Google Gen AI SDK、`thinkingLevel: HIGH` |
| `gemini-4-carbon-high` | `gemini-4-carbon` | Google Gen AI SDK、`thinkingLevel: HIGH` |
| `gemini-4-neon-high` | `gemini-4-neon` | Google Gen AI SDK、`thinkingLevel: HIGH` |
| `gemini-4-hydrogen-xhigh` | `gemini-4-hydrogen` | Google Gen AI SDK（3.3.0 以上）、`thinkingLevel: XHIGH`、出力上限 65536 |
| `bedrock-ergo-1-0` | `us.amazon.ergo-1.0` | AWS SDK v3 の Converse API。US クロスリージョン推論プロファイル |

Vertex AI のモデルはいずれも `global` ロケーションです。生成時の `max_tokens` は既定で 16384 で、
Hydrogen だけ 65536 にしています（Gemini の思考トークンもこの上限に含まれます。
xhigh は思考だけで 32K トークン以上使うことがあるためです）。
Gemini はストリーミングで呼び出します（Vertex AI のサーバー側上限が unary 10 分・ストリーミング 20 分のため）。

## 言語とプリセット

- **Python**（3.12+、型ヒント・PEP 8）: LRU キャッシュの実装 / ログ集計のバグ修正
- **TypeScript**（5.x strict、Node.js 22）: 並列数制限付きタスク実行 / コールバック→async/await のリファクタリング
- **Java**（21）: スレッドセーフなレートリミッタ / 在庫管理のバグ修正

「既存コード」欄は任意です。入力するとバグ修正・リファクタリング・機能追加の
対象として、指示と一緒にモデルへ渡します。

モデルには「コードブロック1つだけを出力」するよう指示し、サーバー側でフェンス
（```` ``` ````）を取り除いてから UI と判定役に渡します（`taskPrompts.ts` の `extractCode`）。

## Setup

Node.js 22 が必要です（`nvm use 22.23.2`）。

```fish
npm install
cp server/.env.example server/.env
# server/.env を編集（下記 "Auth" を参照）
npm run dev
```

API は `http://localhost:8791`、クライアントは `http://localhost:5176` で起動します
（llm-test-writing の 8790/5175 と重ならないポートにしています）。

## Auth

`gcloud auth application-default login` を一度実行し、`server/.env` に
`VERTEX_PROJECT_ID` / `VERTEX_REGION` を設定します。Claude も Gemini も
同じプロジェクト・リージョン・ADC を使います。

Bedrock（Ergo）は AWS SDK のデフォルト認証チェーンを使います。`aws login` 済みの
`default` プロファイル、または `npm run dev` を実行するシェルで export した
`AWS_ACCESS_KEY_ID` などが使われます。呼び出し元リージョンは `server/.env` の
`BEDROCK_REGION`（既定 `us-east-1`）です。

`us.amazon.ergo-1.0` は us-east-1 / us-east-2 / **us-west-1** / us-west-2 に振り分けられます。
SCP でリージョンを制限している場合は、us-west-1 も許可しておく必要があります。
許可していないと、us-west-1 に振り分けられたときだけ断続的に `AccessDeniedException` になります。

## LLM-as-judge（Opus 5.5）

`server/.env` の `JUDGE_TARGET_ID`（既定 `vertex-opus-5-5`）が、生成コードを
まとめて採点します。コードは実行せず、モデルが頭の中でトレースしてレビューします。

- 候補はシャッフルして `A`, `B`, `C` のラベルだけを渡し、どのモデルの出力かは
  判定役に伝えません（`server/src/judge.ts`）。
- **Opus 5.5 は判定役であると同時に比較対象でもある**ため、自己優遇バイアス
  （self-preference bias）がかかる可能性があります。
- Opus 5.5 は強制ツール呼び出し（`tool_choice: {type: "tool"}` / `"any"`）に
  対応しておらず、400 を返します。また、このプロジェクトでは組織ポリシー
  `constraints/vertexai.allowedPartnerModelFeatures` により structured outputs
  （`output_config.format`）も使えません。そのため、`submit_scores` ツールを1つだけ渡して
  `tool_choice: {type: "auto"}` とし、プロンプトで呼び出しを指示しています。
  まれにツールを呼ばずに終わった場合はエラーを返します（リトライはしません）。
- Opus 5.5 は thinking が常時有効で、effort の既定値は `medium` です。判定では
  `output_config.effort: "high"` を指定し、`max_tokens` は 16000 にしています。

組織ポリシーで `publishers/anthropic/models/claude-opus-5-5:structured_outputs` を
許可すれば、`output_config.format` による JSON スキーマ保証に切り替えられます。

## API

- `GET /api/targets` — Target 一覧と `judgeTargetId`
- `POST /api/generate/compare` — `{language, instruction, sourceCode?, targetIds}` → `{results: CodingResult[]}`
- `POST /api/judge` — `{language, instruction, sourceCode?, candidates: [{targetId, code}]}` → `{judgeTargetId, evaluations, overallVerdict}`（候補は2件以上）

fish からの呼び出し例:

```fish
set -x API http://localhost:8791
curl -s -X POST $API/api/generate/compare -H 'Content-Type: application/json' \
  -d '{"language":"python","instruction":"連続する同じ値を (値, 個数) にまとめる関数 run_length_encode を実装してください。","targetIds":["vertex-opus-5-5","gemini-4-argon-high","gemini-4-carbon-high"]}' \
  > gen.json
```

## Known limitations（サンプルアプリであり、本番用途ではありません）

- 生成コードは実行・コンパイルしていません。正確性もレビューによる推定です。
- ストリーミングには対応していません。
- LLM-as-judge のスコアは1つのモデルによる主観的な評価です。特に自己優遇バイアスに注意してください。
