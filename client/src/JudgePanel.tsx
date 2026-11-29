import type {CodingResult, JudgeResult} from './types';

const CRITERIA: {key: 'correctness' | 'readability' | 'idiomatic' | 'robustness'; label: string}[] = [
  {key: 'correctness', label: '正確性'},
  {key: 'readability', label: '可読性'},
  {key: 'idiomatic', label: '言語らしさ'},
  {key: 'robustness', label: '堅牢性'},
];

export function JudgePanel({judge, results}: {judge: JudgeResult; results: CodingResult[]}) {
  const labelFor = (targetId: string) => results.find(r => r.targetId === targetId)?.label ?? targetId;

  return (
    <div className="judge-panel">
      <div className="judge-table-wrap">
        <table className="judge-table">
          <thead>
            <tr>
              <th>候補</th>
              {CRITERIA.map(c => (
                <th key={c.key}>{c.label}</th>
              ))}
              <th>合計</th>
              <th>講評</th>
            </tr>
          </thead>
          <tbody>
            {judge.evaluations.map(e => (
              <tr key={e.targetId}>
                <td>
                  <span className="judge-anon-label">{e.label}</span> {labelFor(e.targetId)}
                </td>
                {CRITERIA.map(c => (
                  <td key={c.key}>{e[c.key]}</td>
                ))}
                <td>
                  <strong>{CRITERIA.reduce((sum, c) => sum + e[c.key], 0)}</strong>
                </td>
                <td>{e.comment}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="judge-verdict">
        <strong>総合講評:</strong> {judge.overallVerdict}
      </div>
    </div>
  );
}
