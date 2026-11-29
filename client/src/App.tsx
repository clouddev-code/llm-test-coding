import {FormEvent, useEffect, useState} from 'react';
import {ResultPanel} from './ResultPanel';
import {JudgePanel} from './JudgePanel';
import type {CodingResult, CompareResponse, JudgeResult, Language, TargetInfo, TargetsResponse} from './types';

const LANGUAGE_LABELS: Record<Language, string> = {
  python: 'Python',
  typescript: 'TypeScript',
  java: 'Java',
};

const LANGUAGES = Object.keys(LANGUAGE_LABELS) as Language[];

interface Preset {
  language: Language;
  label: string;
  instruction: string;
  sourceCode?: string;
}

const PRESETS: Preset[] = [
  {
    language: 'python',
    label: 'LRUキャッシュの実装',
    instruction:
      '容量を指定できる LRU キャッシュクラス LRUCache を実装してください。get(key) と put(key, value) はどちらも' +
      '平均 O(1) で動作すること。functools.lru_cache や collections.OrderedDict は使わず、辞書と双方向連結リストで' +
      '実装してください。容量 0 以下の指定は ValueError としてください。動作確認用の簡単な使用例を ' +
      'if __name__ == "__main__": に含めてください。',
  },
  {
    language: 'python',
    label: 'ログ集計のバグ修正',
    instruction:
      '既存コードは、アクセスログからステータスコードごとの件数と、パスごとの平均レスポンスタイムを集計する関数です。' +
      'バグを見つけて修正してください。空行や不正な行はスキップすること。修正箇所にはコメントで理由を書いてください。',
    sourceCode: `def summarize(lines):
    status_counts = {}
    path_times = {}
    for line in lines:
        # format: "<method> <path> <status> <ms>"
        method, path, status, ms = line.split(" ")
        status_counts[status] = status_counts.get(status, 0) + 1
        path_times.setdefault(path, []).append(ms)
    avg = {}
    for path, times in path_times.items():
        avg[path] = sum(times) / len(times) - 1
    return status_counts, avg`,
  },
  {
    language: 'typescript',
    label: '並列数制限付きタスク実行',
    instruction:
      '非同期タスク（() => Promise<T> の配列）を、同時実行数を limit 件までに制限して実行する関数 runWithConcurrency を' +
      '実装してください。結果は入力と同じ順序で返し、各タスクは失敗時に指数バックオフで最大 retries 回までリトライします。' +
      '最終的に失敗したタスクがあっても他のタスクは継続し、結果は成功/失敗を判別できる判別共用体の配列で返してください。' +
      '外部ライブラリは使わないでください。',
  },
  {
    language: 'typescript',
    label: 'コールバック→async/await',
    instruction:
      '既存コードを async/await を使った読みやすいコードにリファクタリングしてください。' +
      'any を排除して型を定義し、エラーは握りつぶさず呼び出し元で扱えるようにしてください。外部から見た振る舞いは維持すること。',
    sourceCode: `import * as fs from 'fs';

export function loadConfigs(paths: any, cb: any) {
  var results: any = [];
  var done = 0;
  if (paths.length === 0) return cb(null, []);
  paths.forEach(function (p: any, i: any) {
    fs.readFile(p, 'utf8', function (err: any, data: any) {
      if (err) { console.log(err); results[i] = null; }
      else {
        try { results[i] = JSON.parse(data); }
        catch (e) { results[i] = null; }
      }
      done++;
      if (done === paths.length) cb(null, results.filter(function (r: any) { return r != null; }));
    });
  });
}`,
  },
  {
    language: 'java',
    label: 'スレッドセーフなレートリミッタ',
    instruction:
      'トークンバケット方式のスレッドセーフなレートリミッタ RateLimiter を実装してください。' +
      'コンストラクタで容量（最大トークン数）と毎秒の補充レートを受け取り、boolean tryAcquire() と ' +
      'boolean tryAcquire(int permits) を提供すること。時刻はテストしやすいよう差し替え可能にしてください。' +
      '複数スレッドから呼び出す簡単なデモを main に含めてください。',
  },
  {
    language: 'java',
    label: '在庫管理のバグ修正',
    instruction:
      '既存コードの在庫管理クラスにはいくつかのバグがあります。すべて見つけて修正し、Java 21 らしい書き方に整えてください。' +
      '修正箇所にはコメントで理由を書いてください。',
    sourceCode: `import java.util.*;

public class Inventory {
    static class Item {
        String sku; int qty;
        Item(String sku, int qty) { this.sku = sku; this.qty = qty; }
        public boolean equals(Object o) { return ((Item) o).sku == this.sku; }
    }

    private List<Item> items = new ArrayList<>();

    public void add(String sku, int qty) {
        for (Item it : items) {
            if (it.sku == sku) { it.qty += qty; return; }
        }
        items.add(new Item(sku, qty));
    }

    public void removeEmpty() {
        for (Item it : items) {
            if (it.qty == 0) items.remove(it);
        }
    }

    public int total() {
        int sum = 0;
        for (int i = 0; i <= items.size(); i++) sum += items.get(i).qty;
        return sum;
    }
}`,
  },
];

export function App() {
  const [targets, setTargets] = useState<TargetInfo[]>([]);
  const [judgeTargetId, setJudgeTargetId] = useState<string | null>(null);
  const [selectedTargetIds, setSelectedTargetIds] = useState<string[]>([]);
  const [targetsError, setTargetsError] = useState<string | null>(null);

  const [language, setLanguage] = useState<Language>(PRESETS[0].language);
  const [instruction, setInstruction] = useState(PRESETS[0].instruction);
  const [sourceCode, setSourceCode] = useState(PRESETS[0].sourceCode ?? '');

  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<CodingResult[] | null>(null);
  const [networkError, setNetworkError] = useState<string | null>(null);

  const [judgeLoading, setJudgeLoading] = useState(false);
  const [judgeResult, setJudgeResult] = useState<JudgeResult | null>(null);
  const [judgeError, setJudgeError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/targets')
      .then(res => res.json())
      .then((data: TargetsResponse) => {
        setTargets(data.targets);
        setJudgeTargetId(data.judgeTargetId);
        setSelectedTargetIds(data.targets.map(t => t.id));
      })
      .catch(err => setTargetsError(err instanceof Error ? err.message : String(err)));
  }, []);

  function applyPreset(preset: Preset) {
    setLanguage(preset.language);
    setInstruction(preset.instruction);
    setSourceCode(preset.sourceCode ?? '');
  }

  function selectLanguage(l: Language) {
    // Switch to the first preset for the language, rather than leaving the
    // previous language's instruction/source code in place.
    const preset = PRESETS.find(p => p.language === l);
    if (preset) {
      applyPreset(preset);
    } else {
      setLanguage(l);
      setInstruction('');
      setSourceCode('');
    }
  }

  function toggleTarget(id: string) {
    setSelectedTargetIds(prev => (prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id]));
  }

  async function runCompare(e?: FormEvent) {
    e?.preventDefault();
    if (!instruction.trim() || loading) return;
    if (selectedTargetIds.length === 0) return;

    setLoading(true);
    setNetworkError(null);
    setJudgeResult(null);
    setJudgeError(null);
    try {
      const res = await fetch('/api/generate/compare', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          language,
          instruction,
          sourceCode: sourceCode.trim() ? sourceCode : undefined,
          targetIds: selectedTargetIds,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Server returned ${res.status}`);
      }
      const data: CompareResponse = await res.json();
      setResults(data.results);
    } catch (err) {
      setNetworkError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  async function runJudgeRequest() {
    if (!results || judgeLoading) return;
    const candidates = results.filter(r => r.ok).map(r => ({targetId: r.targetId, code: r.code}));
    if (candidates.length < 2) return;

    setJudgeLoading(true);
    setJudgeError(null);
    try {
      const res = await fetch('/api/judge', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          language,
          instruction,
          sourceCode: sourceCode.trim() ? sourceCode : undefined,
          candidates,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Server returned ${res.status}`);
      }
      const data: JudgeResult = await res.json();
      setJudgeResult(data);
    } catch (err) {
      setJudgeError(err instanceof Error ? err.message : String(err));
    } finally {
      setJudgeLoading(false);
    }
  }

  const okResultCount = results?.filter(r => r.ok).length ?? 0;

  return (
    <div className="app">
      <header className="app-header">
        <h1>コーディング能力比較 — Opus 5.5 vs Gemini 4</h1>
        <p className="subtitle">
          同じ指示・同じ既存コードを、Vertex AI 上の <strong>Claude Opus 5.5</strong> /{' '}
          <strong>Gemini 4 Argon</strong> / <strong>Gemini 4 Carbon</strong> /{' '}
          <strong>Gemini 4 Neon</strong> / <strong>Gemini 4 Hydrogen</strong> に送り、Python・TypeScript・Java
          のコーディング能力を比較します。生成後は LLM-as-judge による自動採点も実行できます。
        </p>
      </header>

      {targetsError && <div className="render-error network-error">比較対象の取得に失敗しました: {targetsError}</div>}

      <form className="prompt-form" onSubmit={runCompare}>
        <div className="task-type-row">
          {LANGUAGES.map(l => (
            <button
              type="button"
              key={l}
              className={`task-type-btn ${language === l ? 'active' : ''}`}
              onClick={() => selectLanguage(l)}
            >
              {LANGUAGE_LABELS[l]}
            </button>
          ))}
        </div>

        <div className="presets">
          {PRESETS.filter(p => p.language === language).map(p => (
            <button type="button" key={p.label} className="preset-btn" onClick={() => applyPreset(p)}>
              {p.label}
            </button>
          ))}
        </div>

        <label className="field-label">
          指示
          <textarea
            value={instruction}
            onChange={e => setInstruction(e.target.value)}
            rows={4}
            placeholder="どんなコードを書いてほしいか指示してください…"
          />
        </label>

        <label className="field-label">
          既存コード（任意 — バグ修正・リファクタリング・機能追加の対象）
          <textarea
            className="code-input"
            value={sourceCode}
            onChange={e => setSourceCode(e.target.value)}
            rows={sourceCode ? 12 : 3}
            spellCheck={false}
            placeholder="新規実装の場合は空欄のままで構いません…"
          />
        </label>

        <div className="target-row">
          {targets.map(t => (
            <label key={t.id} className="target-checkbox">
              <input
                type="checkbox"
                checked={selectedTargetIds.includes(t.id)}
                onChange={() => toggleTarget(t.id)}
              />
              {t.label}
            </label>
          ))}
        </div>

        <div className="form-row">
          <button type="submit" className="submit-btn" disabled={loading || selectedTargetIds.length === 0}>
            {loading ? `${selectedTargetIds.length}件を生成中…` : `比較を実行（${selectedTargetIds.length}件）`}
          </button>
        </div>
      </form>

      {networkError && <div className="render-error network-error">{networkError}</div>}

      <main className={`compare-grid cols-${Math.max(selectedTargetIds.length, 1)}`}>
        {(results ?? selectedTargetIds.map(id => ({id}))).map((r, i) => {
          const result = results?.[i];
          const targetLabel = result?.label ?? targets.find(t => t.id === selectedTargetIds[i])?.label ?? '—';
          return <ResultPanel key={result?.targetId ?? i} title={targetLabel} loading={loading} result={result} />;
        })}
      </main>

      {results && (
        <section className="judge-section">
          <header className="judge-header">
            <h2>LLM-as-judge 採点</h2>
            <p className="subtitle">
              生成されたコードをラベル（A, B, C…）に匿名化した上で
              {judgeTargetId ? ` ${targets.find(t => t.id === judgeTargetId)?.label ?? judgeTargetId} ` : ' '}
              に採点させます（コードは実行せず、レビューのみ）。判定モデル自身の出力も候補に含まれるため、自己優遇バイアスがかかる可能性がある点に注意してください。
            </p>
          </header>

          <button
            type="button"
            className="submit-btn"
            onClick={runJudgeRequest}
            disabled={judgeLoading || okResultCount < 2}
          >
            {judgeLoading ? '採点中…' : '採点する'}
          </button>
          {okResultCount < 2 && <div className="muted">採点には成功した結果が2件以上必要です。</div>}

          {judgeError && <div className="render-error network-error">{judgeError}</div>}

          {judgeResult && results && <JudgePanel judge={judgeResult} results={results} />}
        </section>
      )}
    </div>
  );
}
