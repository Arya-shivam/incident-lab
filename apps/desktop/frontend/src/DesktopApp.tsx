import {lazy, Suspense, useCallback, useEffect, useRef, useState} from 'react';
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  Boxes,
  ChevronRight,
  Clock3,
  Code2,
  Cpu,
  Database,
  Download,
  Globe,
  HardDrive,
  Layers,
  LayoutDashboard,
  Radio,
  Search,
  Server,
  Settings,
  Sparkles,
} from 'lucide-react';
import {List} from '../bindings/incidentlab/desktop/internal/catalog/catalogservice';
import type {Catalog} from '../bindings/incidentlab/desktop/internal/catalog/models';
import {GetConfig} from '../bindings/incidentlab/desktop/internal/ai/service';
import type {Config} from '../bindings/incidentlab/desktop/internal/ai/models';
import {DetectRuntimes, ListLLD} from '../bindings/incidentlab/desktop/internal/runner/service';
import type {LLDCard, RuntimeStatus} from '../bindings/incidentlab/desktop/internal/runner/models';
import {
  GetDashboard,
  GetDraft,
  SaveDraft,
} from '../bindings/incidentlab/desktop/internal/store/service';
import type {DashboardSummary, ExerciseProgress} from '../bindings/incidentlab/desktop/internal/store/models';
import {AppShell, Button, TextInput} from '@mantine/core';
import {Empty, ErrorNotice, Mark} from '../../../web/src/ui';

import CoachPanel from './CoachPanel';
import SettingsView from './SettingsView';
import UpdateMenu from './UpdateMenu';
import WorkspaceView from './WorkspaceView';

const CodeEditor = lazy(() => import('../../../web/src/CodeEditor'));
type Load<T> = {status: 'loading'} | {status: 'ready'; value: T} | {status: 'failed'; message: string};
type View = 'dashboard' | 'lld' | 'domains' | 'incidents' | 'scratchpad' | 'settings';

const providerShortNames: Record<string, string> = {
  'claude-cli': 'Claude CLI',
  'codex-cli': 'Codex CLI',
  'gemini-cli': 'Gemini CLI',
  'api-key': 'API Key',
  none: 'Not connected',
};

function message(error: unknown) {
  return error instanceof Error ? error.message : 'The desktop operation could not be completed.';
}

function relativeTime(iso: string) {
  if (!iso) return '';
  const diff = Math.max(0, Date.now() - Date.parse(iso));
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export default function DesktopApp() {
  const [catalog, setCatalog] = useState<Load<Catalog>>({status: 'loading'});
  const [lldCards, setLldCards] = useState<LLDCard[]>([]);
  const [runtimes, setRuntimes] = useState<RuntimeStatus[]>([]);
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [aiConfig, setAiConfig] = useState<Config | null>(null);
  const [revision, setRevision] = useState(0);
  const [view, setView] = useState<View>('dashboard');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [scratchCoachOpen, setScratchCoachOpen] = useState(false);

  const draftKey = 'incident-lab.go-draft.v1';
  const starterDraft = 'package main\n\nfunc main() {\n\t\n}\n';

  const [draft, setDraft] = useState(() => {
    try {
      const saved = localStorage.getItem(draftKey);
      return {text: saved ?? starterDraft, status: saved === null ? 'Changes save locally' : 'Saved locally'};
    } catch {
      return {text: starterDraft, status: 'Storage unavailable. Export before closing.'};
    }
  });

  const refreshDashboard = useCallback(() => {
    void GetDashboard()
      .then(summary => setDashboard(summary))
      .catch(() => {});
  }, []);

  const refreshAI = useCallback(() => {
    void GetConfig()
      .then(cfg => setAiConfig(cfg))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshDashboard();
    refreshAI();
    void ListLLD()
      .then(cards => setLldCards(cards ?? []))
      .catch(() => {});
    void DetectRuntimes()
      .then(rts => setRuntimes(rts ?? []))
      .catch(() => {});
    void GetDraft('scratchpad.go')
      .then(dbDraft => {
        if (dbDraft && dbDraft.trim() !== '') {
          setDraft(prev => (prev.text === starterDraft ? {text: dbDraft, status: 'Saved locally'} : prev));
        }
      })
      .catch(() => {});
  }, [refreshDashboard, refreshAI]);

  function edit(text: string) {
    try {
      localStorage.setItem(draftKey, text);
      setDraft({text, status: 'Saved locally'});
    } catch {
      setDraft({text, status: 'Save failed. Export before closing.'});
    }
    void SaveDraft('scratchpad.go', text).catch(() => {});
  }

  function exportDraft() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([draft.text], {type: 'text/plain'}));
    link.download = 'main.go';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  useEffect(() => {
    let active = true;
    setCatalog({status: 'loading'});
    const request = List();
    request
      .then(value => {
        if (active) setCatalog({status: 'ready', value});
      })
      .catch(error => {
        if (active) setCatalog({status: 'failed', message: message(error)});
      });
    return () => {
      active = false;
      request.cancel();
    };
  }, [revision]);

  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (...parts: string[]) => terms.every(term => parts.join(' ').toLowerCase().includes(term));
  const [level, setLevel] = useState('');

  const switchView = (next: View) => {
    setLevel('');
    window.scrollTo(0, 0);
    setView(next);
    setSelected(null);
    setQuery('');
  };

  const openExercise = (id: string) => {
    setSelected(id);
    window.scrollTo(0, 0);
  };

  const closeExercise = () => {
    const previous = selected;
    setSelected(null);
    refreshDashboard();
    window.requestAnimationFrame(() => document.getElementById(`brief-${previous}`)?.focus());
  };

  const domains = catalog.status === 'ready'
    ? (catalog.value.domains ?? []).filter(lab =>
        matches(lab.title, lab.summary, lab.domain, lab.language, lab.difficulty, ...(lab.variants ?? []).map(v => v.language), ...(lab.stack ?? []))
      )
    : [];
  const incidents = catalog.status === 'ready'
    ? (catalog.value.incidents ?? []).filter(lab => matches(lab.title, lab.alert, lab.impact, lab.severity))
    : [];
  const filteredLLD = lldCards.filter(card =>
    matches(card.title, card.summary, card.companies, card.difficulty, ...(card.languages ?? []))
  );

  const labs = catalog.status === 'ready' ? catalog.value.domains ?? [] : [];
  const alerts = catalog.status === 'ready' ? catalog.value.incidents ?? [] : [];
  const totalExercises = lldCards.length + labs.length + alerts.length;

  const progressById = new Map<string, ExerciseProgress>();
  for (const item of dashboard?.progress ?? []) {
    progressById.set(item.exerciseId, item);
  }

  const levels = ['Guided', 'Intermediate', 'Advanced'].map((name, i) => ({
    name,
    color: ['#1f6b37', '#c2410c', '#7a2306'][i],
    count: labs.filter(lab => lab.difficulty === name).length,
  }));

  const menu = [
    {id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard},
    {id: 'lld', label: 'LLD & Coding', icon: Cpu, count: lldCards.length},
    {id: 'domains', label: 'Bug-fix labs', icon: BookOpen, count: labs.length},
    {id: 'incidents', label: '3 AM incidents', icon: Radio, count: alerts.length},
    {id: 'scratchpad', label: 'Scratchpad', icon: Code2},
    {id: 'settings', label: 'Settings', icon: Settings},
  ] as const;

  const rows = view === 'incidents' ? incidents : domains.filter(lab => !level || lab.difficulty === level);
  const home = view === 'dashboard';
  const isIdeMode = Boolean(selected) || view === 'scratchpad';
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('ide-mode', isIdeMode);
    if (isIdeMode) window.scrollTo(0, 0);
    return () => {
      document.documentElement.classList.remove('ide-mode');
    };
  }, [isIdeMode]);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.key.toLowerCase() !== 'k' || !search.current) return;
      event.preventDefault();
      search.current.select();
    };
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  const incident = alerts[0];
  const beginnerPick = lldCards[0];
  const localRuntimesReady = runtimes.filter(r => r.id !== 'docker' && r.ready).map(r => r.name.replace(' (Node.js)', ''));

  const icons: Record<string, typeof Server> = {Backend: Server, Database, DevOps: Boxes, Frontend: Globe, Caching: HardDrive};
  const aiConnected = Boolean(aiConfig && aiConfig.provider !== 'none');
  const aiLabel = providerShortNames[aiConfig?.provider ?? 'none'] ?? 'Not connected';

  return (
    <AppShell navbar={{width: isIdeMode ? 56 : {base: 56, md: 214}, breakpoint: 0}}>
      <a href="#desktop-main" className="desktop-skip">Skip to content</a>
      <AppShell.Navbar className={`sidebar${isIdeMode ? ' sidebar-rail' : ''}`}>
        <div className="brand"><Mark /><span>Incident Lab</span></div>
        <small>Workspace</small>
        <nav aria-label="Practice views">
          {menu.map(item => {
            const {id, label, icon: Icon} = item;
            return (
              <button
                key={id}
                data-view={id}
                aria-label={label}
                title={label}
                aria-current={view === id && !selected ? 'page' : undefined}
                onClick={() => switchView(id)}
              >
                <Icon size={16} />
                <span>{label}</span>
                {'count' in item && <b>{item.count}</b>}
              </button>
            );
          })}
        </nav>
        {!isIdeMode && (
          <div className="breakdown">
            <small>Difficulty</small>
            {levels.map(l => (
              <button
                key={l.name}
                aria-pressed={level === l.name}
                onClick={() => {
                  if (!home) switchView('domains');
                  setSelected(null);
                  setLevel(level === l.name ? '' : l.name);
                  window.scrollTo(0, 0);
                }}
              >
                <i style={{background: l.color}} />
                {l.name}
                <b>{l.count}</b>
              </button>
            ))}
          </div>
        )}
        <footer>
          <button
            type="button"
            className="sidebar-ai-pill"
            onClick={() => switchView('settings')}
            title="AI CLI Subscription Settings"
          >
            <Sparkles size={15} className={aiConnected ? 'ok-icon' : ''} />
            <span>{aiConnected ? aiLabel : 'Connect CLI'}</span>
          </button>
        </footer>
      </AppShell.Navbar>

      <AppShell.Main id="desktop-main" tabIndex={-1}>
        <header>
          <span>Workspace</span>
          <ChevronRight size={13} />
          <strong>{menu.find(item => item.id === view)?.label}</strong>
          {selected && <><ChevronRight size={13} />IDE</>}
          {!selected && view !== 'scratchpad' && view !== 'settings' && (
            <TextInput
              ref={search}
              type="search"
              aria-label="Search exercises"
              placeholder="Search exercises"
              leftSection={<Search size={15} />}
              rightSection={!query && <kbd>Ctrl K</kbd>}
              rightSectionWidth={54}
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          )}
          <UpdateMenu onOpenSettings={() => switchView('settings')} />
        </header>

        {selected ? (
          <div className="content-ide">
            <WorkspaceView
              exerciseId={selected}
              aiConfig={aiConfig}
              onClose={closeExercise}
              onOpenSettings={() => switchView('settings')}
              onChanged={refreshDashboard}
            />
          </div>
        ) : view === 'scratchpad' ? (
          <div className="content-ide">
            <section className="ide-shell" aria-label="Scratchpad workspace">
              <div className="ide-topbar">
                <div className="ide-topbar-left">
                  <h1>Scratchpad</h1>
                  <span className="pill pill-muted">Machine coding · URL shortener</span>
                </div>
                <div className="ide-topbar-right desktop-toolbar">
                  <span role="status" className="ide-save-badge">{draft.status}</span>
                  <Button size="xs" leftSection={<Download size={14} />} onClick={exportDraft}>Export main.go</Button>
                  <Button
                    size="xs"
                    variant={scratchCoachOpen ? 'filled' : 'default'}
                    leftSection={<Sparkles size={13} />}
                    onClick={() => setScratchCoachOpen(v => !v)}
                  >
                    AI Coach
                  </Button>
                </div>
              </div>
              <div className={`ide-body${scratchCoachOpen ? ' with-coach' : ''}`}>
                <div className="ide-left">
                  <div className="ide-left-scroll ide-prose">
                    <h3>Machine coding · URL shortener</h3>
                    <p>Write a Go program that creates short links and resolves them to the original URL. Keep links in memory for one session.</p>
                    <ul>
                      <li>Accept HTTP and HTTPS URLs. Reject malformed input.</li>
                      <li>Return the same code for a repeated URL. Distinct URLs must never overwrite each other.</li>
                      <li>Report unknown codes and preserve query strings and fragments on lookup.</li>
                    </ul>
                    <p className="ide-runtime-note">
                      Want instant unit tests in Java, Python, JavaScript, or Go? Open <strong>URL Shortener Service</strong> under <strong>LLD &amp; Coding</strong>.
                    </p>
                    <Button size="xs" variant="light" onClick={() => openExercise('lld-url-shortener')}>
                      Open graded LLD version <ArrowUpRight size={14} />
                    </Button>
                  </div>
                </div>
                <div className="ide-center">
                  <div className="ide-editor-bar">
                    <div className="ide-file-tabs">
                      <button type="button" className="ide-file-tab active">
                        <span>scratchpad.go</span>
                      </button>
                    </div>
                  </div>
                  <div className="ide-editor-wrap">
                    <Suspense fallback={<Empty>Loading local editor…</Empty>}>
                      <CodeEditor path="scratchpad.go" content={draft.text} change={edit} readOnly={false} />
                    </Suspense>
                  </div>
                </div>
                {scratchCoachOpen && (
                  <div className="ide-right">
                    <CoachPanel
                      embedded
                      exerciseId="scratchpad"
                      language="Go"
                      codeContext={draft.text}
                      aiConfig={aiConfig}
                      onOpenSettings={() => switchView('settings')}
                      onActivity={refreshDashboard}
                    />
                  </div>
                )}
              </div>
            </section>
          </div>
        ) : (
          <div className="content">
            {view === 'settings' ? (
              <SettingsView
                onConfigSaved={cfg => setAiConfig(cfg)}
                onDataChanged={refreshDashboard}
              />
            ) : view === 'lld' ? (
              <section className="library">
                <div className="page-head" style={{marginBottom: 20}}>
                  <h1>LLD &amp; Machine Coding</h1>
                  <p className="muted">
                    Real interview rounds from your saved prep list. Pick Java, Python, or JavaScript — tests run locally on your PC with zero Docker.
                  </p>
                </div>
                <div className="grid labels">
                  <span>Exercise</span>
                  <span>Difficulty</span>
                  <span>Duration</span>
                </div>
                {filteredLLD.map(card => {
                  const prog = progressById.get(card.id);
                  return (
                    <article key={card.id}>
                      <button className="grid row" id={'brief-' + card.id} onClick={() => openExercise(card.id)}>
                        <span className="name">
                          <i><Cpu size={16} /></i>
                          <span>
                            <strong>
                              {card.title}
                              <span className="pill pill-ok row-pill">Runs locally</span>
                              {prog?.status === 'completed' && <span className="pill pill-ok row-pill">Done</span>}
                              {prog?.status === 'in_progress' && <span className="pill pill-info row-pill">In progress</span>}
                            </strong>
                            <span>{(card.languages ?? []).join(' · ')} — {card.companies}</span>
                          </span>
                        </span>
                        <span className="difficulty">
                          <i style={{background: levels.find(l => l.name === card.difficulty)?.color ?? '#c2410c'}} />
                          {card.difficulty}
                        </span>
                        <span className="time"><Clock3 size={14} />{card.duration}</span>
                        <ChevronRight size={17} />
                      </button>
                    </article>
                  );
                })}
                {!filteredLLD.length && <Empty>No matching LLD exercises.</Empty>}
              </section>
            ) : (
              <>
                {home && (
                  <>
                    <div className="dashboard-head">
                      <div>
                        <h1>Dashboard</h1>
                        <p className="muted">
                          Practice LLD, bug fixes, and real incidents in a full IDE.
                          {localRuntimesReady.length > 0 && ` Local runtimes ready: ${localRuntimesReady.join(', ')}.`}
                        </p>
                      </div>
                    </div>

                    <section className="stat-grid" aria-label="Progress summary">
                      <div className="stat-card">
                        <span>Completed</span>
                        <strong>{dashboard?.completedCount ?? 0}<em> / {totalExercises || 19}</em></strong>
                      </div>
                      <div className="stat-card">
                        <span>In progress</span>
                        <strong>{dashboard?.inProgressCount ?? 0}</strong>
                      </div>
                      <div className="stat-card">
                        <span>AI questions</span>
                        <strong>{dashboard?.questionsAsked ?? 0}</strong>
                      </div>
                      <button type="button" className="stat-card stat-card-btn" onClick={() => switchView('settings')}>
                        <span>AI Coach</span>
                        <strong className={aiConnected ? 'text-ok' : ''}>{aiLabel}</strong>
                      </button>
                    </section>

                    {dashboard?.lastExercise ? (
                      <section className="resume-card" aria-label="Continue last exercise">
                        <div>
                          <span className="kicker">Pick up where you left off</span>
                          <h2>{dashboard.lastExercise.title}</h2>
                          <p className="muted">
                            {dashboard.lastExercise.status === 'completed' ? 'Completed' : 'In progress'} · Last opened {relativeTime(dashboard.lastExercise.lastOpenedAt)}
                          </p>
                        </div>
                        <Button
                          size="xs"
                          className="btn-sunrise"
                          rightSection={<ArrowUpRight size={15} />}
                          onClick={() => openExercise(dashboard.lastExercise!.exerciseId)}
                        >
                          Resume in IDE
                        </Button>
                      </section>
                    ) : beginnerPick ? (
                      <section className="resume-card start-here-card" aria-label="Beginner start guide">
                        <div>
                          <span className="kicker">Start coding right away — no Docker needed</span>
                          <h2>{beginnerPick.title}</h2>
                          <p className="muted">
                            {beginnerPick.summary} Choose Java, Python, or JavaScript and run real tests locally.
                          </p>
                        </div>
                        <Button
                          size="xs"
                          className="btn-sunrise"
                          rightSection={<ArrowUpRight size={15} />}
                          onClick={() => openExercise(beginnerPick.id)}
                        >
                          Open in IDE
                        </Button>
                      </section>
                    ) : null}

                    <div className="dashboard-split">
                      <section className="activity-card" aria-label="Recent activity">
                        <div className="section-head">
                          <h2><Activity size={15} /> What you've been doing</h2>
                          <span className="muted">Saved in SQLite</span>
                        </div>
                        {(dashboard?.recentActivity ?? []).length === 0 ? (
                          <p className="activity-empty">No activity yet. Open any LLD or bug-fix exercise to write code, run tests, and track your progress automatically.</p>
                        ) : (
                          <ul className="activity-list">
                            {(dashboard?.recentActivity ?? []).slice(0, 7).map(item => (
                              <li key={item.id}>
                                {item.exerciseId && item.exerciseId !== 'scratchpad' ? (
                                  <button
                                    type="button"
                                    className="activity-row"
                                    onClick={() => openExercise(item.exerciseId)}
                                  >
                                    <span className="activity-dot" />
                                    <span className="activity-detail">{item.detail}</span>
                                    <time>{relativeTime(item.createdAt)}</time>
                                  </button>
                                ) : (
                                  <div className="activity-row">
                                    <span className="activity-dot" />
                                    <span className="activity-detail">{item.detail}</span>
                                    <time>{relativeTime(item.createdAt)}</time>
                                  </div>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </section>

                      <div className="overview">
                        <div className="feature">
                          <button onClick={() => switchView('scratchpad')}>
                            <span><Code2 size={16} />Machine coding<ArrowUpRight size={16} /></span>
                            <strong>URL shortener</strong>
                            <span>Go <em>·</em> {draft.status === 'Saved locally' ? 'Resume coding' : 'Start coding'}</span>
                          </button>
                        </div>
                        {incident && (
                          <button className="alert" id={'brief-' + incident.id} onClick={() => openExercise(incident.id)}>
                            <span><Radio size={16} />3 AM incident<ArrowUpRight size={16} /></span>
                            <strong>{incident.title}</strong>
                            <span>{incident.severity} <em>·</em> {incident.duration}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {lldCards.length > 0 && (
                      <section className="lld-strip" aria-label="LLD and Machine Coding">
                        <div className="tools">
                          <h2>LLD &amp; Machine Coding <span>{lldCards.length} · Java / Python / JS · Runs locally</span></h2>
                          <button type="button" className="text-button" onClick={() => switchView('lld')}>View all</button>
                        </div>
                        <div className="lld-cards">
                          {lldCards.slice(0, 3).map(card => {
                            const prog = progressById.get(card.id);
                            return (
                              <button key={card.id} type="button" className="lld-card" onClick={() => openExercise(card.id)}>
                                <div className="provider-tile-top">
                                  <span className="pill pill-ok">Runs locally</span>
                                  {prog?.status === 'completed' && <span className="pill pill-ok">Done</span>}
                                </div>
                                <strong>{card.title}</strong>
                                <p>{card.summary}</p>
                                <span className="lld-langs">{(card.languages ?? []).join(' · ')}</span>
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    )}
                  </>
                )}

                <section className="library">
                  <div className="tools">
                    <h2>{view === 'incidents' ? 'Incident briefs' : 'Bug-fix library'} <span>{rows.length}</span></h2>
                    {view !== 'incidents' && (
                      <select aria-label="Difficulty" value={level} onChange={e => setLevel(e.target.value)}>
                        <option value="">All levels</option>
                        {levels.map(l => <option key={l.name}>{l.name}</option>)}
                      </select>
                    )}
                  </div>
                  {catalog.status === 'loading' && <Empty>Loading local exercises…</Empty>}
                  {catalog.status === 'failed' && <ErrorNotice retry={() => setRevision(v => v + 1)}>{catalog.message}</ErrorNotice>}
                  {catalog.status === 'ready' && (
                    <>
                      <div className="grid labels">
                        <span>Exercise</span>
                        <span>{view === 'incidents' ? 'Severity' : 'Difficulty'}</span>
                        <span>Duration</span>
                      </div>
                      {rows.map(lab => {
                        const isIncident = 'alert' in lab;
                        const domain = 'domain' in lab ? lab.domain : 'Incident';
                        const Icon = isIncident ? Radio : icons[domain] ?? Layers;
                        const difficulty = 'difficulty' in lab ? lab.difficulty : lab.severity;
                        const needsDocker = isIncident || ('requiresDocker' in lab && lab.requiresDocker);
                        const prog = progressById.get(lab.id);

                        return (
                          <article key={lab.id}>
                            <button
                              className="grid row"
                              id={'brief-' + lab.id}
                              onClick={() => openExercise(lab.id)}
                            >
                              <span className="name">
                                <i data-domain={domain}><Icon size={16} /></i>
                                <span>
                                  <strong>
                                    {lab.title}
                                    {needsDocker ? (
                                      <span className="pill pill-muted row-pill">Needs Docker</span>
                                    ) : (
                                      <span className="pill pill-ok row-pill">Runs locally</span>
                                    )}
                                    {prog?.status === 'completed' && <span className="pill pill-ok row-pill">Done</span>}
                                    {prog?.status === 'in_progress' && <span className="pill pill-info row-pill">In progress</span>}
                                  </strong>
                                  <span>{isIncident ? lab.impact : [domain, ...(lab.variants ?? []).map(v => v.language)].join(' · ')}</span>
                                </span>
                              </span>
                              <span className="difficulty">
                                <i style={{background: levels.find(l => l.name === difficulty)?.color ?? '#ff5b14'}} />
                                {difficulty}
                              </span>
                              <span className="time"><Clock3 size={14} />{lab.duration}</span>
                              <ChevronRight size={17} />
                            </button>
                          </article>
                        );
                      })}
                      {!rows.length && <Empty>No matches. Try another search or clear your filters.</Empty>}
                    </>
                  )}
                </section>
              </>
            )}
          </div>
        )}
      </AppShell.Main>
    </AppShell>
  );
}
