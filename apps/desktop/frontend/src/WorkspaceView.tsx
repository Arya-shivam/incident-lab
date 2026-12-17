import {lazy, Suspense, useEffect, useRef, useState} from 'react';
import {Button} from '@mantine/core';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Container,
  FileCode2,
  Lightbulb,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Terminal,
  XCircle,
} from 'lucide-react';
import type {Config} from '../bindings/incidentlab/desktop/internal/ai/models';
import {
  OpenWorkspace,
  ResetWorkspace,
  RunTests,
  SaveFile,
} from '../bindings/incidentlab/desktop/internal/runner/service';
import type {RunResult, WorkspaceData} from '../bindings/incidentlab/desktop/internal/runner/models';
import {GetProgress, SaveNotes, SetStatus} from '../bindings/incidentlab/desktop/internal/store/service';
import type {ExerciseProgress} from '../bindings/incidentlab/desktop/internal/store/models';
import {Empty, ErrorNotice} from '../../../web/src/ui';
import CoachPanel from './CoachPanel';
import WorkbenchLaunch from './WorkbenchLaunch';

const CodeEditor = lazy(() => import('../../../web/src/CodeEditor'));

type LeftTab = 'brief' | 'files' | 'notes';
type ConsoleTab = 'cases' | 'raw';

export default function WorkspaceView({
  exerciseId,
  initialLanguage = '',
  aiConfig,
  onClose,
  onOpenSettings,
  onChanged,
}: {
  exerciseId: string;
  initialLanguage?: string;
  aiConfig: Config | null;
  onClose: () => void;
  onOpenSettings: () => void;
  onChanged: () => void;
}) {
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [language, setLanguage] = useState(initialLanguage);
  const [files, setFiles] = useState<Record<string, string>>({});
  const [activeFile, setActiveFile] = useState('');
  const [saveLabel, setSaveLabel] = useState('Saved to SQLite');

  const [leftTab, setLeftTab] = useState<LeftTab>('brief');
  const [coachOpen, setCoachOpen] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [consoleTab, setConsoleTab] = useState<ConsoleTab>('cases');

  const [running, setRunning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);

  const [progress, setProgress] = useState<ExerciseProgress | null>(null);
  const [notes, setNotes] = useState('');
  const [notesStatus, setNotesStatus] = useState('');

  const headingRef = useRef<HTMLHeadingElement>(null);
  const fileSaveTimer = useRef<number | null>(null);
  const notesTimer = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    setResult(null);
    void OpenWorkspace(exerciseId, language)
      .then(async data => {
        if (!active) return;
        setWorkspace(data);
        setLanguage(data.activeLanguage);
        const map: Record<string, string> = {};
        for (const f of data.files ?? []) {
          map[f.path] = f.content;
        }
        setFiles(map);
        setActiveFile(data.entryFile || data.files?.[0]?.path || '');
        setSaveLabel('Saved to SQLite');
        const prog = await GetProgress(data.exerciseId).catch(() => null);
        if (active && prog) {
          setProgress(prog);
          setNotes(prog.notes ?? '');
        }
        onChanged();
      })
      .catch(cause => {
        if (active) setLoadError(cause instanceof Error ? cause.message : 'Could not load workspace.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      if (fileSaveTimer.current) window.clearTimeout(fileSaveTimer.current);
      if (notesTimer.current) window.clearTimeout(notesTimer.current);
    };
  }, [exerciseId, language, onChanged]);

  useEffect(() => {
    if (workspace) headingRef.current?.focus();
  }, [workspace?.exerciseId]);

  function onEditFile(nextContent: string) {
    if (!workspace || !activeFile) return;
    setFiles(prev => ({...prev, [activeFile]: nextContent}));
    setSaveLabel('Saving…');
    if (fileSaveTimer.current) window.clearTimeout(fileSaveTimer.current);
    const exId = workspace.exerciseId;
    const lang = workspace.activeLanguage;
    const path = activeFile;
    fileSaveTimer.current = window.setTimeout(() => {
      void SaveFile(exId, lang, path, nextContent)
        .then(() => setSaveLabel('Saved to SQLite'))
        .catch(() => setSaveLabel('Save failed'));
    }, 300);
  }

  async function flushActiveFile() {
    if (!workspace || !activeFile) return;
    if (fileSaveTimer.current) {
      window.clearTimeout(fileSaveTimer.current);
      fileSaveTimer.current = null;
    }
    await SaveFile(workspace.exerciseId, workspace.activeLanguage, activeFile, files[activeFile] ?? '');
    setSaveLabel('Saved to SQLite');
  }

  async function execute(submit: boolean) {
    if (!workspace || running || submitting) return;
    if (submit) setSubmitting(true);
    else setRunning(true);
    setConsoleOpen(true);
    try {
      await flushActiveFile();
      const res = await RunTests(workspace.exerciseId, workspace.activeLanguage, submit);
      setResult(res);
      setConsoleTab((res.cases?.length ?? 0) > 0 ? 'cases' : 'raw');
      if (submit && res.passed) {
        const prog = await GetProgress(workspace.exerciseId).catch(() => null);
        if (prog) setProgress(prog);
      }
      onChanged();
    } catch (cause) {
      setResult({
        passed: false,
        passedCount: 0,
        totalCount: 0,
        durationMs: 0,
        engine: 'local',
        needsDocker: false,
        output: cause instanceof Error ? cause.message : 'Test execution failed.',
        cases: [],
        error: cause instanceof Error ? cause.message : 'Test execution failed.',
      });
      setConsoleTab('raw');
    } finally {
      setRunning(false);
      setSubmitting(false);
    }
  }

  async function handleReset() {
    if (!workspace) return;
    const data = await ResetWorkspace(workspace.exerciseId, workspace.activeLanguage);
    const map: Record<string, string> = {};
    for (const f of data.files ?? []) map[f.path] = f.content;
    setFiles(map);
    setActiveFile(data.entryFile || data.files?.[0]?.path || '');
    setResult(null);
    setSaveLabel('Reset to starter');
  }

  function updateNotes(next: string) {
    setNotes(next);
    setNotesStatus('Saving…');
    if (notesTimer.current) window.clearTimeout(notesTimer.current);
    if (!workspace) return;
    const {exerciseId: exId, title, kind} = workspace;
    notesTimer.current = window.setTimeout(() => {
      void SaveNotes(exId, title, kind, next)
        .then(updated => {
          setProgress(updated);
          setNotesStatus('Saved to SQLite');
          onChanged();
        })
        .catch(() => setNotesStatus('Save failed'));
    }, 450);
  }

  async function toggleCompleted() {
    if (!workspace) return;
    const nextStatus = progress?.status === 'completed' ? 'in_progress' : 'completed';
    const updated = await SetStatus(workspace.exerciseId, workspace.title, workspace.kind, nextStatus);
    setProgress(updated);
    onChanged();
  }

  const fileNames = Object.keys(files);
  const hasCodeWorkspace = fileNames.length > 0;
  const activeCode = activeFile ? files[activeFile] ?? '' : '';

  if (loading) {
    return (
      <section className="ide-loading desktop-brief">
        <button className="text-button" onClick={onClose}><ArrowLeft size={16} /> Back to exercises</button>
        <Empty>Loading workspace…</Empty>
      </section>
    );
  }

  if (loadError || !workspace) {
    return (
      <section className="ide-loading desktop-brief">
        <button className="text-button" onClick={onClose}><ArrowLeft size={16} /> Back to exercises</button>
        <ErrorNotice>{loadError || 'Exercise not found.'}</ErrorNotice>
      </section>
    );
  }

  return (
    <section className="ide-shell desktop-brief" aria-label="Exercise workspace">
      <div className="ide-topbar">
        <div className="ide-topbar-left">
          <button type="button" className="ide-back" onClick={onClose}>
            <ArrowLeft size={15} /> Back
          </button>
          <span className="ide-divider" />
          <h1 ref={headingRef} tabIndex={-1}>{workspace.title}</h1>
          {workspace.difficulty && <span className="pill pill-muted">{workspace.difficulty}</span>}
          {workspace.runsLocally && workspace.runtimeReady ? (
            <span className="pill pill-ok">Runs locally</span>
          ) : (
            <span className="pill pill-warn">Needs Docker</span>
          )}
        </div>

        <div className="ide-topbar-right">
          {(workspace.languages?.length ?? 0) > 1 && (
            <select
              className="ide-lang-select"
              aria-label="Language"
              value={workspace.activeLanguage}
              onChange={e => setLanguage(e.target.value)}
            >
              {(workspace.languages ?? []).map(lang => (
                <option key={lang} value={lang}>{lang}</option>
              ))}
            </select>
          )}

          {hasCodeWorkspace && (
            <>
              <Button
                size="xs"
                variant="default"
                leftSection={<RotateCcw size={13} />}
                onClick={() => void handleReset()}
                title="Reset starter files"
              >
                Reset
              </Button>
              <Button
                size="xs"
                variant="default"
                loading={running}
                leftSection={<Play size={13} />}
                onClick={() => void execute(false)}
              >
                Run tests
              </Button>
              <Button
                size="xs"
                loading={submitting}
                leftSection={<Send size={13} />}
                onClick={() => void execute(true)}
              >
                Submit
              </Button>
            </>
          )}

          <Button
            size="xs"
            variant={progress?.status === 'completed' ? 'light' : 'default'}
            leftSection={progress?.status === 'completed' ? <CheckCircle2 size={13} className="ok-icon" /> : <Circle size={13} />}
            onClick={() => void toggleCompleted()}
          >
            {progress?.status === 'completed' ? 'Completed' : 'Mark done'}
          </Button>

          <Button
            size="xs"
            variant={coachOpen ? 'filled' : 'default'}
            leftSection={<Sparkles size={13} />}
            onClick={() => setCoachOpen(v => !v)}
          >
            AI Coach
          </Button>
        </div>
      </div>

      <div className={`ide-body${coachOpen ? ' with-coach' : ''}`}>
        {/* Left Pane: Brief / Files / Notes */}
        <div className="ide-left">
          <div className="ide-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={leftTab === 'brief'} onClick={() => setLeftTab('brief')}>
              Brief
            </button>
            {hasCodeWorkspace && (
              <button type="button" role="tab" aria-selected={leftTab === 'files'} onClick={() => setLeftTab('files')}>
                Files ({fileNames.length})
              </button>
            )}
            <button type="button" role="tab" aria-selected={leftTab === 'notes'} onClick={() => setLeftTab('notes')}>
              Notes
            </button>
          </div>

          <div className="ide-left-scroll">
            {leftTab === 'brief' && (
              <div className="ide-prose">
                <p className="ide-runtime-note">{workspace.runtimeNote}</p>
                {workspace.scenario && <p className="ide-scenario">{workspace.scenario}</p>}
                <div className="prose-text">{workspace.brief}</div>

                {(workspace.objectives?.length ?? 0) > 0 && (
                  <>
                    <h3>Objectives</h3>
                    <ul>{(workspace.objectives ?? []).map(item => <li key={item}>{item}</li>)}</ul>
                  </>
                )}

                {(workspace.requirements?.length ?? 0) > 0 && (
                  <>
                    <h3>{workspace.kind === 'lld' ? 'Requirements' : 'Investigation steps'}</h3>
                    <ol>{(workspace.requirements ?? []).map(item => <li key={item}>{item}</li>)}</ol>
                  </>
                )}

                {(workspace.hints?.length ?? 0) > 0 && (
                  <div className="ide-hints">
                    <h3><Lightbulb size={14} /> Hints</h3>
                    {(workspace.hints ?? []).map((hint, idx) => (
                      <details key={idx} className="ide-hint-item">
                        <summary>Hint {idx + 1}</summary>
                        <p>{hint}</p>
                      </details>
                    ))}
                  </div>
                )}
              </div>
            )}

            {leftTab === 'files' && (
              <div className="ide-file-tree">
                <div className="ide-file-tree-head">
                  <span>Workspace files</span>
                  <small>{saveLabel}</small>
                </div>
                {fileNames.map(name => (
                  <button
                    key={name}
                    type="button"
                    className={`ide-file-row${activeFile === name ? ' active' : ''}`}
                    onClick={() => setActiveFile(name)}
                  >
                    <FileCode2 size={14} />
                    <span>{name}</span>
                  </button>
                ))}
              </div>
            )}

            {leftTab === 'notes' && (
              <div className="ide-notes-pane">
                <div className="notes-head">
                  <h3>My notes</h3>
                  <span className="muted">{notesStatus || 'Auto-saved to SQLite'}</span>
                </div>
                <textarea
                  rows={14}
                  value={notes}
                  placeholder="Write down hypotheses, edge cases, design notes, or lessons learned…"
                  onChange={e => updateNotes(e.target.value)}
                />
              </div>
            )}
          </div>
        </div>

        {/* Center Pane: Code Editor + Bottom Test Console (OR Docker launch panel for infra labs) */}
        <div className="ide-center">
          {hasCodeWorkspace ? (
            <>
              <div className="ide-editor-bar">
                <div className="ide-file-tabs">
                  {fileNames.map(name => (
                    <button
                      key={name}
                      type="button"
                      className={`ide-file-tab${activeFile === name ? ' active' : ''}`}
                      onClick={() => setActiveFile(name)}
                    >
                      <FileCode2 size={13} />
                      <span>{name}</span>
                    </button>
                  ))}
                </div>
                <span className="ide-save-badge">{saveLabel}</span>
              </div>

              <div className="ide-editor-wrap">
                <Suspense fallback={<Empty>Loading code editor…</Empty>}>
                  <CodeEditor
                    path={activeFile}
                    content={activeCode}
                    change={onEditFile}
                    readOnly={false}
                  />
                </Suspense>
              </div>

              <div className={`ide-console${consoleOpen ? ' open' : ''}`}>
                <div className="ide-console-head">
                  <button
                    type="button"
                    className="ide-console-toggle"
                    onClick={() => setConsoleOpen(v => !v)}
                  >
                    <Terminal size={14} />
                    <strong>Test Output</strong>
                    {result && (
                      <span className={`pill ${result.passed ? 'pill-ok' : 'pill-warn'}`}>
                        {result.totalCount > 0
                          ? `${result.passedCount}/${result.totalCount} passed`
                          : result.passed ? 'Passed' : 'Failed'}
                      </span>
                    )}
                    {result && result.durationMs > 0 && (
                      <span className="ide-duration">{result.durationMs} ms · {result.engine}</span>
                    )}
                    {consoleOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                  </button>

                  {consoleOpen && result && (
                    <div className="ide-console-tabs">
                      <button
                        type="button"
                        className={consoleTab === 'cases' ? 'active' : ''}
                        onClick={() => setConsoleTab('cases')}
                      >
                        Checks ({result.cases?.length ?? 0})
                      </button>
                      <button
                        type="button"
                        className={consoleTab === 'raw' ? 'active' : ''}
                        onClick={() => setConsoleTab('raw')}
                      >
                        Console
                      </button>
                    </div>
                  )}
                </div>

                {consoleOpen && (
                  <div className="ide-console-body">
                    {!result ? (
                      <p className="ide-console-empty">
                        Press <strong>Run tests</strong> to compile and check your {workspace.activeLanguage} code locally (no Docker needed).
                      </p>
                    ) : result.needsDocker ? (
                      <div className="ide-console-notice">
                        <p>{result.error}</p>
                      </div>
                    ) : consoleTab === 'cases' && (result.cases?.length ?? 0) > 0 ? (
                      <ul className="ide-case-list">
                        {(result.cases ?? []).map((c, idx) => (
                          <li key={idx} className={c.passed ? 'case-pass' : 'case-fail'}>
                            {c.passed ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                            <span>{c.name}</span>
                            {c.detail && <code>{c.detail}</code>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <pre className="ide-console-raw">{result.output || result.error || 'No output.'}</pre>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="ide-docker-stage">
              <div className="ide-docker-card">
                <div className="ide-docker-icon"><Container size={24} /></div>
                <h2>This lab needs Docker containers</h2>
                <p>
                  <strong>{workspace.title}</strong> runs real infrastructure (PostgreSQL, Redis, or Kubernetes) inside isolated Linux containers so you can debug real production behavior.
                </p>
                <p className="muted">
                  Standalone coding &amp; LLD exercises run directly on your PC with zero Docker. Start Docker Desktop only when you're ready to run this infrastructure lab.
                </p>
                <WorkbenchLaunch onStarted={onChanged} />
              </div>
            </div>
          )}
        </div>

        {/* Right Drawer: Code-Aware AI Coach */}
        {coachOpen && (
          <div className="ide-right">
            <CoachPanel
              embedded
              exerciseId={workspace.exerciseId}
              language={workspace.activeLanguage}
              codeContext={activeCode ? `// File: ${activeFile}\n${activeCode}` : ''}
              testOutput={result?.output ?? ''}
              aiConfig={aiConfig}
              onOpenSettings={onOpenSettings}
              onActivity={onChanged}
            />
          </div>
        )}
      </div>
    </section>
  );
}
