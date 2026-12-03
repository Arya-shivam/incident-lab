import { useState } from 'react';
import type { CheckResult, Debrief } from '@incident-lab/shared';
import { api, errorMessage } from './api';
import { Empty, ErrorNotice, time } from './ui';

type EvidenceProps = { results: CheckResult[]; error: string | null; retry: () => void; kubernetes: boolean; retryRun?: (id: string) => void };

const statusLabel: Record<CheckResult['status'], string> = {
  queued: 'Queued', running: 'Running', passed: 'Passed', failed: 'Needs work', unavailable: 'Couldn’t grade',
};

function Result({ result, label, retryRun, children }: { result: CheckResult; label: string; retryRun?: (id: string) => void; children?: React.ReactNode }) {
  return <details className="check-result" open>
    <summary><strong>{label}</strong><span className={`result-status result-${result.status}`}>{statusLabel[result.status]}</span><time dateTime={result.createdAt}>{time(result.createdAt)}</time></summary>
    {result.snapshotId && <p className="snapshot-id">Snapshot <code>{result.snapshotId}</code></p>}
    <pre>{result.output || (result.completedAt ? 'The grader returned no output.' : 'Waiting for grader output…')}</pre>
    {result.status === 'unavailable' && retryRun && <button className="retry-grade" onClick={() => retryRun(result.id)}>Retry grading</button>}
    {children}
  </details>;
}

export function CheckHistory({ results, error, retry, kubernetes, retryRun }: EvidenceProps) {
  const checks = results.filter(result => result.kind === 'check');
  return <div className="evidence-content">
    {error && <ErrorNotice retry={retry}>{error}</ErrorNotice>}
    <p className="evidence-note">{kubernetes ? 'Checks inspect the current live cluster, including changes made with kubectl or Helm.' : 'Checks evaluate saved files in an isolated environment.'} Use Submit snapshot to keep a graded submission.</p>
    {!checks.length ? <Empty>No checks have run yet.</Empty> : checks.map(result =>
      <Result key={result.id} result={result} label={kubernetes ? 'Live cluster check' : 'Workspace snapshot check'} retryRun={retryRun} />)}
  </div>;
}

function RevealDebrief({ result }: { result: CheckResult }) {
  const [debrief, setDebrief] = useState<Debrief | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reveal = async () => {
    setError(null);
    setBusy(true);
    try {
      setDebrief(await api<Debrief>(`/attempts/${encodeURIComponent(result.attemptId)}/submissions/${encodeURIComponent(result.id)}/debrief`));
    } catch (cause) { setError(`Could not reveal the debrief: ${errorMessage(cause)}`); }
    finally { setBusy(false); }
  };
  return <section className="incident-explanation" aria-label="Debrief">
    {debrief ? <>
      <h3>Debrief</h3><div className="prose-text">{debrief.explanation}</div>
      {debrief.resources.length > 0 && <><h3>Read further</h3><ul className="brief-resources">{debrief.resources.map(resource =>
        <li key={resource.url}><a href={resource.url} target="_blank" rel="noreferrer">{resource.title}</a></li>)}</ul></>}
    </> : <>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <button disabled={busy} onClick={() => void reveal()}>{busy ? 'Loading debrief…' : 'Reveal debrief'}</button>
      <p className="muted">Contains the diagnosis and reference repair. You can retry without reading it.</p>
    </>}
  </section>;
}

export function ReviewPanel({ results, error, retry, kubernetes, retryRun }: EvidenceProps) {
  const submissions = results.filter(result => result.kind === 'submission');
  return <div className="evidence-content review-content">
    {error && <ErrorNotice retry={retry}>{error}</ErrorNotice>}
    <div className="review-intro"><h3>Submission review</h3><p>{kubernetes ? 'Each submission rebuilds a fresh cluster from your saved chart. Ad-hoc changes to the live cluster are not captured.' : 'Each submission grades an immutable snapshot in a fresh environment.'} Later edits do not change earlier submissions.</p></div>
    {!submissions.length ? <Empty>Submit a snapshot to see its grade and diff here.</Empty> : submissions.map(result =>
      <Result key={result.id} result={result} label="Saved submission" retryRun={retryRun}>
        <details className="submission-diff"><summary>Snapshot diff</summary><pre>{result.diff ?? 'No diff was returned for this snapshot.'}</pre></details>
        {result.completedAt && (result.status === 'passed' || result.status === 'failed') && <RevealDebrief result={result} />}
      </Result>)}
  </div>;
}

type Replay = { runId: string; startedAt: string; requests: number; succeeded: number; timeouts: number; retries: number; p95Ms: number };
const replayPrefix = 'INCIDENT_REPLAY ';
function replayRuns(logs: string) {
  const runs = new Map<string, Replay>();
  for (const line of logs.split('\n')) {
    if (!line.startsWith(replayPrefix)) continue;
    try {
      const { runId, startedAt, requests, succeeded, timeouts, retries, p95Ms }: Partial<Replay> = JSON.parse(line.slice(replayPrefix.length));
      if (typeof runId !== 'string' || !runId || runId.length > 128 ||
          typeof startedAt !== 'string' || !Number.isFinite(Date.parse(startedAt)) ||
          typeof requests !== 'number' || !Number.isSafeInteger(requests) || requests <= 0 ||
          typeof succeeded !== 'number' || !Number.isSafeInteger(succeeded) || succeeded < 0 || succeeded > requests ||
          typeof timeouts !== 'number' || !Number.isSafeInteger(timeouts) || timeouts < 0 || timeouts > requests - succeeded ||
          typeof retries !== 'number' || !Number.isSafeInteger(retries) || retries < 0 ||
          typeof p95Ms !== 'number' || !Number.isFinite(p95Ms) || p95Ms < 0) continue;
      runs.set(runId, { runId, startedAt, requests, succeeded, timeouts, retries, p95Ms });
    } catch { /* An incomplete or malformed log line isn't a completed replay. */ }
  }
  return [...runs.values()].slice(-6).reverse();
}

export function ReplayEvidence({ logs, error, refresh, openTerminal, running }: {
  logs: string | null; error: string | null; refresh: () => void; openTerminal: () => void; running: boolean;
}) {
  const runs = logs ? replayRuns(logs) : [];
  return <div className="evidence-content replay-evidence">
    <div className="section-heading"><h3>Replay evidence</h3><button className="text-button" onClick={refresh}>Refresh</button></div>
    {error && <ErrorNotice retry={refresh}>{error}</ErrorNotice>}
    <p className="evidence-note">Recent replays from application logs. Success, timeouts, and p95 are per checkout; retries count additional sends. Compare runs of the same workload.</p>
    {!runs.length ? <><Empty>{logs === null && !error ? 'Loading replay evidence…' : 'No completed replay is in the available logs.'}</Empty>
      {running && <button onClick={openTerminal}>Open terminal</button>}</> :
      <div className="replay-table"><table><caption className="sr-only">Completed replay measurements, newest first</caption>
        <thead><tr><th scope="col">Started</th><th scope="col">Succeeded</th><th scope="col">Timeouts</th><th scope="col">Retries</th><th scope="col">p95</th></tr></thead>
        <tbody>{runs.map(run => <tr key={run.runId}><th scope="row"><time dateTime={run.startedAt}>{new Date(run.startedAt).toLocaleTimeString()}</time><small><code title={run.runId}>{run.runId.slice(0, 15)}</code></small></th><td>{run.succeeded} / {run.requests}</td><td>{run.timeouts}</td><td>{run.retries}</td><td>{run.p95Ms.toLocaleString(undefined, { maximumFractionDigits: 1 })} ms</td></tr>)}</tbody>
      </table></div>}
  </div>;
}
