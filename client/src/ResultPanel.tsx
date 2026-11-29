import type {CodingResult} from './types';

export function ResultPanel({title, loading, result}: {title: string; loading: boolean; result?: CodingResult}) {
  return (
    <section className="panel">
      <header className="panel-header">
        <h2>{title}</h2>
        {result && <span className="model-badge">{result.model}</span>}
      </header>

      {loading && <div className="muted">生成中…</div>}

      {!loading && !result && <div className="muted">まだ実行されていません。</div>}

      {!loading && result && (
        <>
          <div className="panel-meta">
            <span>{result.latencyMs.toLocaleString()} ms</span>
            {result.usage && (
              <span>
                入力 {result.usage.inputTokens} / 出力 {result.usage.outputTokens} トークン
              </span>
            )}
            {result.ok && <span>{result.code.split('\n').length} 行</span>}
            <span className={result.ok ? 'status-ok' : 'status-error'}>{result.ok ? '成功' : '失敗'}</span>
          </div>

          {result.error && <div className="render-error">{result.error}</div>}

          {result.ok && (
            <div className="code-output">
              <pre>
                <code>{result.code}</code>
              </pre>
            </div>
          )}
        </>
      )}
    </section>
  );
}
