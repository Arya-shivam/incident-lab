import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { ArrowLeft, ArrowUpRight, ExternalLink, MoreHorizontal, Play, RefreshCw, Save, Square } from 'lucide-react';
import type { Attempt, CheckResult, ClusterInfo, FileEntry, Lab, Session, WorkspaceFile } from '@incident-lab/shared';
import { api, errorMessage } from './api';
import { Empty, ErrorNotice } from './ui';
import { NextStep } from './Guidance';
import { useSaves } from './useSaves';
import Assistant from './Assistant';
import CodeEditor from './CodeEditor';
import { CheckHistory, ReplayEvidence, ReviewPanel } from './Evidence';
import FileTree from './FileTree';
import LabTerminal from './LabTerminal';
import ResizeHandle from './ResizeHandle';

import './workbench.css';

const tabs = { terminal: 'Terminal', replay: 'Replay', logs: 'Container logs', checks: 'Checks', review: 'Review' } as const;
const regions = { brief: 'Brief', code: 'Files', terminal: 'Terminal', evidence: 'Evidence', assistant: 'Assistant' } as const;
type BottomTab = keyof typeof tabs;
type Region = keyof typeof regions;
type ViewMemory = { file: string | null; region: Region; tab: BottomTab; assistantHidden: boolean };
function loadView(id: string): Partial<ViewMemory> {
  try {
    const view = JSON.parse(sessionStorage.getItem(`workbench:${id}`) || '{}');
    return {
      file: typeof view.file === 'string' ? view.file : null,
      region: Object.hasOwn(regions, view.region) ? view.region : undefined,
      tab: Object.hasOwn(tabs, view.tab) ? view.tab : undefined,
      assistantHidden: view.assistantHidden === true,
    };
  } catch { return {}; }
}
export default function Workspace({ initialAttempt, lab, session, leave, initialReview, registerNavigationGuard }: {
  initialAttempt: Attempt; lab: Lab | undefined; session: Session; leave: () => Promise<void>;
  initialReview?: boolean;
  registerNavigationGuard?: (guard: (name: string, afterSave: () => Promise<void>) => Promise<boolean>) => () => void;
}) {
  const [memory] = useState(() => loadView(initialAttempt.id));
  const [attempt, setAttempt] = useState(initialAttempt);
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [selected, setSelected] = useState<string | null>(memory.file ?? null);
  const [documents, setDocuments] = useState<Record<string, string>>({});
  const documentRef = useRef(documents); documentRef.current = documents;
  const selectedRef = useRef(selected); selectedRef.current = selected;
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [notes, setNotes] = useState(initialAttempt.notes);
  const [results, setResults] = useState<CheckResult[]>([]);
  const [logs, setLogs] = useState<string | null>(null);
  const [cluster, setCluster] = useState<ClusterInfo | null>(null);
  const [clusterError, setClusterError] = useState<string | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [logError, setLogError] = useState<string | null>(null);
  const [attemptError, setAttemptError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [bottomTab, setBottomTab] = useState<BottomTab>(initialReview ? 'review' : memory.tab === 'replay' && lab?.kind !== 'incident' ? 'terminal' : memory.tab ?? 'terminal');
  const [region, setRegion] = useState<Region>(initialReview ? 'evidence' : memory.region ?? 'brief');
  const [assistantHidden, setAssistantHidden] = useState(memory.assistantHidden ?? false);
  const [briefTab, setBriefTab] = useState<'incident' | 'notes'>('incident');
  const [leftWidth, setLeftWidth] = useState(280);
  const [rightWidth, setRightWidth] = useState(330);
  const [bottomHeight, setBottomHeight] = useState(lab?.kind === 'incident' ? 310 : 260);
  const saves = useSaves(attempt.id);
  const base = `/attempts/${encodeURIComponent(attempt.id)}`;
  const running = attempt.status === 'running';
  const pendingJob = results.some(result => result.status === 'queued' || result.status === 'running');
  const changing = attempt.status === 'provisioning' || attempt.status === 'stopping';
  const kubernetes = lab?.runtime === 'kubernetes';
  const terminalOnly = lab?.port === 0;
  const incident = lab?.kind === 'incident' ? lab : undefined;
  const lesson = lab?.kind === 'domain' && lab.language === 'Go' ? lab.lesson : undefined;
  useEffect(() => {
    try { sessionStorage.setItem(`workbench:${attempt.id}`, JSON.stringify({ file: selected, region, tab: bottomTab, assistantHidden } satisfies ViewMemory)); }
    catch { /* Workspace browsing preferences are optional. */ }
  }, [attempt.id, selected, region, bottomTab, assistantHidden]);
  useEffect(() => {
    if (initialReview) { setRegion('evidence'); setBottomTab('review'); }
  }, [initialReview]);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const loadFile = useCallback(async (path: string, refresh = false) => {
    setSelected(path); selectedRef.current = path; setFileError(null);
    if (!refresh && Object.hasOwn(documentRef.current, path)) return;
    setFileLoading(true);
    try {
      const file = await api<WorkspaceFile>(`${base}/file?path=${encodeURIComponent(path)}`);
      if (mounted.current) setDocuments(current => ({ ...current, [path]: file.content }));
    } catch (cause) { if (mounted.current) setFileError(`Could not open ${path}: ${errorMessage(cause)}`); }
    finally { if (mounted.current) setFileLoading(false); }
  }, [base]);
  const refreshFiles = useCallback(async (refreshSelected = false) => {
    try {
      if (refreshSelected) await saves.flush();
      const entries = await api<FileEntry[]>(`${base}/files`);
      if (!mounted.current) return;
      setFiles(entries); setFileError(null);
      const path = selectedRef.current && entries.some(file => file.path === selectedRef.current) ? selectedRef.current : entries[0]?.path;
      if (path) await loadFile(path, refreshSelected);
      else { setSelected(null); setDocuments({}); }
    } catch (cause) { if (mounted.current) setFileError(`Could not refresh workspace files: ${errorMessage(cause)}`); }
  }, [base, loadFile, saves.flush]);
  const refreshChecks = useCallback(async () => {
    try {
      const next = await api<CheckResult[]>(`${base}/checks`);
      if (!mounted.current) return;
      setResults(next); setCheckError(null);
    } catch (cause) { if (mounted.current) setCheckError(`Could not load checks: ${errorMessage(cause)}`); }
  }, [base]);
  const refreshLogs = useCallback(async () => {
    try { const next = await api<{ output: string }>(`${base}/logs`); if (mounted.current) { setLogs(next.output); setLogError(null); } }
    catch (cause) { if (mounted.current) setLogError(`Could not load container logs: ${errorMessage(cause)}`); }
  }, [base]);
  const refreshCluster = useCallback(async () => {
    if (!kubernetes) return;
    try { const next = await api<ClusterInfo>(`${base}/cluster`); if (mounted.current) { setCluster(next); setClusterError(null); } }
    catch (cause) { if (mounted.current) setClusterError(`Could not inspect the live cluster: ${errorMessage(cause)}`); }
  }, [base, kubernetes]);
  useEffect(() => { void refreshCluster(); }, [refreshCluster, attempt.status]);
  useEffect(() => { if (running) void refreshFiles(); }, [refreshFiles, running]);
  useEffect(() => { void refreshChecks(); void refreshLogs(); }, [refreshChecks, refreshLogs]);
  useEffect(() => {
    let cancelled = false; let timer: number | undefined;
    const poll = async () => {
      try { const next = await api<Attempt>(base); if (!cancelled) { setAttempt(next); setAttemptError(null); } }
      catch (cause) { if (!cancelled) setAttemptError(`Could not refresh lab status: ${errorMessage(cause)}`); }
      if (!cancelled && (changing || running || pendingJob)) {
        await Promise.all([refreshChecks(), refreshLogs(), refreshCluster()]);
        if (!cancelled) timer = window.setTimeout(() => void poll(), 2500);
      }
    };
    timer = window.setTimeout(() => void poll(), 1500);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [base, changing, running, pendingJob, refreshChecks, refreshLogs, refreshCluster]);
  const actionRunning = useRef(false);
  const runAction = useCallback(async (name: string, action?: () => Promise<void>) => {
    if (actionRunning.current) return false;
    actionRunning.current = true;
    setBusy(name); setActionError(null);
    try { await saves.flush(); if (action) await action(); return true; }
    catch (cause) { setActionError(`${name} failed: ${errorMessage(cause)}`); return false; }
    finally { actionRunning.current = false; setBusy(null); }
  }, [saves.flush]);
  useLayoutEffect(() => registerNavigationGuard?.(runAction), [registerNavigationGuard, runAction]);
  useEffect(() => {
    const save = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void runAction('Save'); }
    };
    window.addEventListener('keydown', save); return () => window.removeEventListener('keydown', save);
  }, [runAction]);
  const job = (kind: 'checks' | 'submissions') => runAction(kind === 'checks' ? kubernetes ? 'Check live cluster' : 'Run checks' : 'Submit snapshot', async () => {
    const result = await api<CheckResult>(`${base}/${kind}`, 'POST');
    setResults(current => [result, ...current.filter(item => item.id !== result.id)]);
    setBottomTab(kind === 'checks' ? 'checks' : 'review'); setRegion('evidence');
  });
  const retryRun = (id: string) => void runAction('Retry grading', async () => {
    const result = await api<CheckResult>(`${base}/results/${encodeURIComponent(id)}/retry`, 'POST');
    setResults(current => current.map(item => item.id === result.id ? result : item));
  });
  const selectRegion = (next: Region) => {
    setRegion(next);
    if (next === 'terminal') setBottomTab('terminal');
    if (next === 'evidence' && bottomTab === 'terminal') setBottomTab(incident ? 'replay' : 'checks');
    if (next === 'evidence' && incident) void refreshLogs();
  };
  const lifecycle = (operation: 'stop' | 'resume' | 'reset') => {
    if (operation === 'stop' && kubernetes && !window.confirm(`Stop “${lab?.title ?? attempt.labId}”? The live cluster will be destroyed. Saved chart files, notes, and submissions are retained. Resume creates a new cluster from your saved chart; ad-hoc cluster changes are not retained.`)) return;
    if (operation === 'reset' && !window.confirm(`Reset “${lab?.title ?? attempt.labId}”? This replaces its workspace with the starter files and discards your current edits. Submitted snapshots remain in history.`)) return;
    void runAction(operation === 'reset' ? 'Reset lab' : operation === 'resume' ? 'Resume lab' : 'Stop lab', async () => {
      const next = await api<Attempt>(`${base}/${operation}`, 'POST', operation === 'reset' ? { confirm: true } : undefined);
      setAttempt(next);
      if (operation === 'reset') {
        setDocuments({}); documentRef.current = {}; setSelected(null); selectedRef.current = null; setFiles([]);
        setNotes(next.notes);
        if (next.status !== 'provisioning' && next.status !== 'stopping') await refreshFiles(true);
      }
    });
  };
  const preview = () => {
    if (!attempt.previewUrl) return;
    const endpoint = `/api${base}/preview`;
    if (attempt.previewUrl !== endpoint) {
      setActionError('Could not open preview: the API returned an unexpected launch URL.');
      return;
    }
    window.open(endpoint, '_blank', 'noopener,noreferrer');
  };
  const style = { '--brief-width': `${leftWidth}px`, '--assistant-width': `${rightWidth}px`, '--bottom-height': `${bottomHeight}px` } as CSSProperties;
  return <main className={`workspace region-${region}${assistantHidden ? ' assistant-hidden' : ''}`} style={style}>
    <div className="workspace-toolbar">
      <button className="back-button" onClick={() => void runAction('Leave workspace', leave)} disabled={!!busy} title="Save and return; running lab stays running" aria-label="Save and go back"><ArrowLeft size={16} /><span>Back</span></button>
      <div className="workspace-title"><h1>{lab?.title ?? attempt.labId}</h1><span>{attempt.status} · <code>{attempt.id.slice(0, 8)}</code></span></div>
      <div className="workspace-actions">
        <button disabled={!!busy} onClick={() => void runAction('Save')} title="Save all files and notes (Ctrl+S)" aria-label="Save all files and notes"><Save size={14} /><span>{saves.saving ? 'Saving…' : saves.dirty ? 'Save edits' : 'Saved'}</span></button>
        {!terminalOnly && attempt.previewUrl && <button onClick={preview} disabled={!running || !!busy} aria-label="Open preview in a new tab"><ExternalLink size={14} /><span>Preview</span></button>}
        <button disabled={!running || !!busy || pendingJob} onClick={() => void job('checks')}><Play size={14} />{kubernetes ? 'Check live cluster' : 'Check'}</button>
        {running ? <button className="primary-button" disabled={!!busy || pendingJob} onClick={() => void job('submissions')}>Submit snapshot</button> :
          <button className="primary-button" disabled={!!busy || changing} onClick={() => lifecycle('resume')}><Play size={14} />{attempt.status === 'failed' ? 'Retry setup' : 'Resume'}</button>}
        <details className="workspace-menu">
          <summary title="Workspace actions" aria-label="Workspace actions"><MoreHorizontal size={17} /></summary>
          <div className="workspace-menu-items" onClick={event => { if ((event.target as Element).closest('button:not(:disabled)')) event.currentTarget.parentElement?.removeAttribute('open'); }}>
            <button className="assistant-toggle" onClick={() => setAssistantHidden(value => !value)}>{assistantHidden ? 'Show assistant' : 'Hide assistant'}</button>
            {running && <button disabled={!!busy} onClick={() => lifecycle('stop')}><Square size={13} />Stop workspace</button>}
            <button disabled={!!busy || changing} onClick={() => lifecycle('reset')}><RefreshCw size={14} />Reset to starter</button>
          </div>
        </details>
      </div>
    </div>
    <NextStep results={results} running={running} />
    {(actionError || saves.error || attemptError || attempt.error) && <div className="workspace-errors">{actionError && <ErrorNotice>{actionError}</ErrorNotice>}{saves.error && <ErrorNotice retry={() => void runAction('Save')}>{saves.error}</ErrorNotice>}{attemptError && <ErrorNotice>{attemptError}</ErrorNotice>}{attempt.error && <ErrorNotice>{attempt.error}</ErrorNotice>}</div>}
    {changing && <div className="runtime-notice" role="status">{attempt.status === 'provisioning' ? kubernetes ? 'Provisioning the workspace and disposable Kubernetes cluster from the saved chart. This can take several minutes. The terminal becomes available when provisioning finishes.' : terminalOnly ? 'Starting the terminal-only workspace. Files and shell become available when it is ready; this lesson has no browser preview.' : 'Starting the service workspace. Files and terminal become available when it is ready; a preview is shown only when the API provides a URL.' : kubernetes ? 'Destroying the live cluster. Saved chart files, notes, and submissions are retained.' : 'Stopping the workspace. Your saved work and submissions are preserved.'}</div>}
    <nav className="region-tabs" aria-label="Workspace region">{(Object.keys(regions) as Region[]).map(value =>
      <button key={value} aria-pressed={region === value} className={region === value ? 'selected' : ''} onClick={() => selectRegion(value)}>{regions[value]}</button>)}</nav>
    <div className="workspace-panes">
      <section className="brief-pane" aria-label={lesson ? `Go lesson ${lesson.order} brief` : 'Lab brief'}>
        <div className="pane-tabs"><button aria-pressed={briefTab === 'incident'} className={briefTab === 'incident' ? 'selected' : ''} onClick={() => setBriefTab('incident')}>{lesson ? `Lesson ${lesson.order}` : 'Lab brief'}</button><button aria-pressed={briefTab === 'notes'} className={briefTab === 'notes' ? 'selected' : ''} onClick={() => setBriefTab('notes')}>Notes</button></div>
        {briefTab === 'notes' ? <div className="notes-panel">
          <label htmlFor="investigation-notes">Investigation notes</label>
          <p className="muted">Hypotheses, evidence, and what you ruled out. Automatically saved with this attempt.</p>
          <textarea id="investigation-notes" value={notes} disabled={!!busy || changing} onChange={event => { setNotes(event.target.value); saves.queue('\0notes', event.target.value); }} placeholder="What have you observed?" />
        </div> : <div className="brief-content">{!lab ? <ErrorNotice>The catalog definition for this saved lab is unavailable. Files and history are still accessible.</ErrorNotice> : <>
          <div className="brief-meta">{incident ? <><span>3 AM Incident</span>{incident.severity && <span>{incident.severity}</span>}</> : lab.kind === 'domain' && <><span>{lab.language}</span><span>{lab.domain}</span><span>{lab.difficulty}</span></>}<span>{lab.duration}</span></div>
          {kubernetes && <section className="cluster-info" aria-label="Live cluster"><div className="section-heading"><h3>Live cluster</h3><button className="text-button" onClick={() => void refreshCluster()}>Refresh</button></div>{clusterError && <ErrorNotice retry={() => void refreshCluster()}>{clusterError}</ErrorNotice>}{cluster ? <><dl><dt>Name</dt><dd><code>{cluster.name}</code></dd><dt>Context</dt><dd><code>{cluster.context}</code></dd><dt>Namespace</dt><dd><code>{cluster.namespace}</code></dd><dt>Status</dt><dd>{cluster.status}</dd></dl><p>{cluster.message}</p><p className="muted">Run these commands in this workspace’s Terminal:</p><pre>{`kubectl config current-context\nkubectl --context ${shellQuote(cluster.context)} get nodes\nkubectl --context ${shellQuote(cluster.context)} get pods --namespace ${shellQuote(cluster.namespace)}\nhelm list --namespace ${shellQuote(cluster.namespace)}`}</pre></> : !clusterError && <p className="muted">Inspecting live cluster metadata…</p>}<p className="muted">Live checks inspect this cluster without rebuilding it. Submit snapshot saves your chart and evaluates it in a separate fresh cluster; terminal-only cluster changes are not part of that submission.</p></section>}
          <h2>{lab.scenario}</h2>
          {incident && <p className="incident-impact"><strong>Impact</strong> {incident.impact}</p>}
          <div className="prose-text">{lab.brief}</div>
          {lesson && <><h3>Concepts</h3><ul>{lesson.concepts.map(concept => <li key={concept}>{concept}</li>)}</ul><h3>Reference documentation</h3><ul className="brief-resources">{lesson.resources.map(resource => <li key={resource.url}><a href={resource.url} target="_blank" rel="noreferrer">{resource.title}<ArrowUpRight size={12} /></a></li>)}</ul></>}
          <h3>{lesson ? 'Try it in the terminal' : 'Reproduce'}</h3><ol>{lab.reproduction.map(item => <li key={item}>{item}</li>)}</ol>
          {incident && running && <button onClick={() => selectRegion('terminal')}>Open terminal</button>}
          <h3>{lesson ? 'Lesson goals' : 'What success looks like'}</h3><ul>{lab.objectives.map(objective => <li key={objective}>{objective}</li>)}</ul>
          <h3>Progressive hints</h3><p className="muted">Open one only when you need a nudge.</p>
          {lab.hints.map((hint, index) => <details className="hint" key={index}><summary>Hint {index + 1}</summary><p>{hint}</p></details>)}
          <div className="brief-footer">
            <p>{kubernetes ? 'Workspace with a live disposable kind cluster' : terminalOnly ? 'Terminal-only workspace · no browser preview' : 'Service workspace'} · lab version {attempt.labVersion}<br />{kubernetes ? 'Stop destroys the live cluster but keeps saved files and notes. Resume recreates it from your saved chart. Reset restores the starter chart.' : 'Stop preserves your work. Reset restores the starter.'}</p>
            {!terminalOnly && !attempt.previewUrl && <p>No browser preview URL is currently available.</p>}
          </div>
        </>}</div>}
      </section>
      <ResizeHandle label="Resize lab brief" value={leftWidth} min={220} max={450} change={setLeftWidth} />
      <div className="investigation-center">
        <section className="code-pane" aria-label="File editor">
          <div className="pane-heading"><h2>Workspace files</h2><button className="text-button" disabled={!running || !!busy || fileLoading} onClick={() => void refreshFiles(true)} title="Save edits, refresh file tree, and reload selected file from disk"><RefreshCw size={13} /> Refresh from disk</button></div>
          {fileError && running && <ErrorNotice retry={() => void refreshFiles(true)}>{fileError}</ErrorNotice>}
          <div className="editor-layout">
            <FileTree files={files} selected={selected} select={path => { if (running) void loadFile(path); }} />
            <div className="editor-column">
              <div className="editor-path"><span>{selected ?? 'No file selected'}</span><span className="muted">{saves.saving ? 'Saving…' : saves.dirty ? 'Unsaved changes' : 'All changes saved'}</span></div>
              <div className="editor-host">{selected && Object.hasOwn(documents, selected) ?
                <CodeEditor path={`${attempt.id}/${selected}`} content={documents[selected]} readOnly={!running || !!busy} change={content => { setDocuments(current => ({ ...current, [selected]: content })); saves.queue(selected, content); }} /> :
                <Empty>{fileLoading ? 'Reading file…' : changing ? 'Waiting for the workspace…' : !running ? 'Resume the workspace to open saved files.' : 'Choose a file to investigate. Use Refresh from disk after terminal edits.'}</Empty>}</div>
            </div>
          </div>
        </section>
        <ResizeHandle label="Resize evidence panel" axis="y" value={bottomHeight} min={160} max={600} change={setBottomHeight} reverse />
        <section className="bottom-pane" aria-label="Investigation evidence">
          <div className="pane-tabs evidence-tabs">{(Object.keys(tabs) as BottomTab[]).filter(tab => tab !== 'replay' || incident).map(tab =>
            <button key={tab} className={bottomTab === tab ? 'selected' : ''} aria-pressed={bottomTab === tab} data-tab={tab} onClick={() => {
              setBottomTab(tab);
              if (tab === 'logs' || tab === 'replay') void refreshLogs();
              if (tab === 'checks' || tab === 'review') void refreshChecks();
            }}>{tabs[tab]}{tab === 'checks' && pendingJob ? ' · running' : ''}</button>)}</div>
          <div className={`bottom-view ${bottomTab === 'terminal' ? '' : 'hidden'}`}><LabTerminal attemptId={attempt.id} running={running} kubernetes={kubernetes} terminalOnly={terminalOnly} /></div>
          {bottomTab === 'replay' && incident && <ReplayEvidence logs={logs} error={logError} refresh={() => void refreshLogs()} openTerminal={() => selectRegion('terminal')} running={running} />}
          {bottomTab === 'logs' && <div className="evidence-content">{logError && <ErrorNotice retry={() => void refreshLogs()}>{logError}</ErrorNotice>}<pre className="container-logs">{logs === null ? 'Loading container logs…' : logs || 'The container has not emitted any logs.'}</pre></div>}
          {bottomTab === 'checks' && <CheckHistory results={results} error={checkError} retry={() => void refreshChecks()} kubernetes={kubernetes} retryRun={!busy && !pendingJob && (!kubernetes || running) ? retryRun : undefined} />}
          {bottomTab === 'review' && <ReviewPanel results={results} error={checkError} retry={() => void refreshChecks()} kubernetes={kubernetes} retryRun={!busy && !pendingJob ? retryRun : undefined} />}
        </section>
      </div>
      <div className="assistant-divider"><ResizeHandle label="Resize assistant pane" value={rightWidth} min={280} max={520} change={setRightWidth} reverse /></div>
      <div className="assistant-region"><Assistant attemptId={attempt.id} session={session} beforeChat={saves.flush} running={running && !busy} /></div>
    </div>
    <footer className="workspace-status"><span>{busy ? `${busy}…` : saves.saving ? 'Saving workspace…' : saves.dirty ? 'Unsaved changes · stay on this page until saved' : 'Workspace saved'}</span><span>{lab?.kind === 'domain' && lab.stack.join(' · ')}<span className="status-shortcut">Ctrl+S to save</span></span></footer>
  </main>;
}
function shellQuote(value: string): string { return `'${value.replaceAll("'", "'\\''")}'`; }
