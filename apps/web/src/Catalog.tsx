import { useEffect, useMemo, useRef, useState, type MouseEventHandler } from 'react';
import { ArrowUpRight, Search, SlidersHorizontal } from 'lucide-react';
import { languages, type Attempt, type CatalogCard, type CheckResult, type DomainCard, type Health, type LabRuntime, type Language } from '@incident-lab/shared';
import { api, errorMessage } from './api';
import { domains, practiceHash, practiceHome, type Browse, type DomainBrowse } from './practiceRouting';
import { Empty, ErrorNotice, time } from './ui';
import { StartHere } from './Guidance';

const attemptStatus: Record<Attempt['status'], string> = {
  provisioning: 'Preparing', running: 'Running', stopping: 'Stopping', stopped: 'Stopped', failed: 'Environment failed',
};

export function activeAttempt(attempts: Attempt[] | null) {
  return attempts?.find(({ status }) => status === 'running' || status === 'provisioning' || status === 'stopping');
}

export type RowFailure = { key: string; message: string; active?: Attempt; setup?: boolean };
export type LabStart = { lab: CatalogCard; language?: Language };

export function labStartKey({ lab, language }: LabStart) {
  return language ? `lab:${lab.id}:${language}` : `lab:${lab.id}`;
}

export function matchesLabStart(attempt: Attempt, { lab, language }: LabStart) {
  return attempt.labId === lab.id && (lab.kind === 'incident' || (attempt.language ?? lab.language) === (language ?? lab.language));
}

type RowActions = {
  labs: CatalogCard[] | null; attempts: Attempt[] | null; active?: Attempt;
  busy: string | null; failure: RowFailure | null;
  follow: MouseEventHandler<HTMLAnchorElement>;
  openHash: (attempt: Attempt, review?: true) => string;
};

function isGoLesson(lab: CatalogCard): lab is DomainCard & { lesson: NonNullable<DomainCard['lesson']> } {
  return lab.kind === 'domain' && lab.language === 'Go' && lab.lesson !== undefined;
}

function setupNotice(health: Health | null, runtime?: LabRuntime) {
  if (!health) return null;
  if (!health.docker) return 'Start Docker to open this workspace.';
  if (!health.database || !health.redis) return 'Start local Postgres and Redis.';
  if (!health.runtimeImage) return 'Build the base runtime image.';
  if (runtime === 'go' && !health.goRuntimeImage) return 'Build the Go runtime image.';
  if (runtime === 'python' && !health.pythonRuntimeImage) return 'Build the Python runtime image.';
  if (runtime === 'kubernetes' && !health.clusterControllerImage) return 'Build the cluster controller image.';
  return null;
}

function RowError({ failure, follow, openHash }: {
  failure: RowFailure; follow: RowActions['follow']; openHash: RowActions['openHash'];
}) {
  return <div className="practice-row-error">
    <ErrorNotice>{failure.message}</ErrorNotice>
    {failure.active && <a className="practice-text-link" href={openHash(failure.active)} onClick={follow}>Return to current workspace <ArrowUpRight size={14} /></a>}
    {failure.setup && <a className="practice-text-link" href="#environment" onClick={follow}>Open Environment <ArrowUpRight size={14} /></a>}
  </div>;
}

function ActiveWorkspace({ active, labs, follow, openHash }: Pick<RowActions, 'active' | 'labs' | 'follow' | 'openHash'>) {
  if (!active) return null;
  return <section className="practice-active" aria-label="Active attempt">
    <div><strong>{labs?.find(lab => lab.id === active.labId)?.title ?? 'Current attempt'}</strong><span>{active.language && `${active.language} · `}{attemptStatus[active.status]}</span></div>
    <a className="practice-action" href={openHash(active)} onClick={follow}>Return to workspace <ArrowUpRight size={14} /></a>
  </section>;
}

type SubmissionSummary = { latest: CheckResult; passed: boolean };
function useSubmissions(attempts: Attempt[] | null, lessonIds?: ReadonlySet<string>) {
  const [result, setResult] = useState<Map<string, SubmissionSummary> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    setResult(null);
    setError(null);
    if (!attempts) return;
    const controller = new AbortController();
    let timer: number | undefined;
    const summaries = new Map<string, SubmissionSummary>();
    const load = async (ids: string[]) => {
      try {
        const entries = await Promise.all(ids.map(async id => {
          const results = await api<CheckResult[]>(`/attempts/${encodeURIComponent(id)}/checks`, 'GET', undefined, controller.signal);
          const latest = results.find(result => result.kind === 'submission');
          if (latest) summaries.set(id, { latest, passed: results.some(result => result.kind === 'submission' && result.status === 'passed') });
          return latest?.status === 'queued' || latest?.status === 'running' ? id : null;
        }));
        if (controller.signal.aborted) return;
        setResult(new Map(summaries));
        const pending = entries.filter((id): id is string => id !== null);
        if (pending.length) timer = window.setTimeout(() => void load(pending), 2500);
      } catch (cause) {
        if (!controller.signal.aborted) setError(`Could not load saved submissions: ${errorMessage(cause)}`);
      }
    };
    void load(attempts.filter(attempt => !lessonIds || lessonIds.has(attempt.labId)).map(({ id }) => id));
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [attempts, lessonIds, revision]);
  return { result, error, retry: () => setRevision(value => value + 1) };
}

function Filters({ browse, change, tools }: {
  browse: DomainBrowse; change: (next: Browse) => void; tools: readonly string[];
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const count = Number(!!browse.domain) + Number(!!browse.tool) + Number(!!browse.language) + Number(!!browse.path);
  return <>
    <button className="practice-filter-trigger" onClick={() => sheet.current?.showModal()} aria-haspopup="dialog">
      <SlidersHorizontal size={16} /> Filters{count > 0 ? ` (${count})` : ''}
    </button>
    <dialog className="practice-filter-sheet" ref={sheet} aria-labelledby="practice-filter-heading">
      <h2 id="practice-filter-heading">Filter domain labs</h2>
      <label>Domain<select value={browse.domain ?? ''} onChange={event => change({ ...browse, domain: domains.find(value => value === event.target.value) })}>
        <option value="">All domains</option>{domains.map(value => <option key={value}>{value}</option>)}
      </select></label>
      <label>Tool<select value={browse.tool ?? ''} onChange={event => change({ ...browse, tool: event.target.value || undefined })}>
        <option value="">All tools</option>
        {browse.tool && !tools.includes(browse.tool) && <option>{browse.tool}</option>}
        {tools.map(value => <option key={value}>{value}</option>)}
      </select></label>
      <label>Language<select value={browse.language ?? ''} onChange={event => change({ ...browse, language: languages.find(value => value === event.target.value) })}>
        <option value="">All languages</option>{languages.map(value => <option key={value}>{value}</option>)}
      </select></label>
      <label>Path<select value={browse.path ?? ''} onChange={event => change({ ...browse, path: event.target.value === 'go' ? 'go' : undefined })}>
        <option value="">All labs</option><option value="go">Go path (lesson order)</option>
      </select></label>
      <div className="practice-filter-actions">
        <button className="text-button" disabled={!count} onClick={() => change({ ...practiceHome, query: browse.query })}>Clear filters</button>
        <form method="dialog"><button className="primary-button">Done</button></form>
      </div>
    </dialog>
  </>;
}

function matches(lab: CatalogCard, browse: Browse, terms: string[]) {
  let text: string;
  if (lab.kind === 'incident') {
    if (browse.page !== 'incidents') return false;
    text = [lab.title, lab.alert, lab.impact, lab.severity, lab.duration].join(' ');
  } else {
    if (browse.page !== 'domains'
      || (browse.domain && lab.domain !== browse.domain)
      || (browse.language && (lab.variants ? !lab.variants.some(({ language }) => language === browse.language) : lab.language !== browse.language))
      || (browse.tool && !lab.stack.includes(browse.tool))
      || (browse.path === 'go' && !isGoLesson(lab))) return false;
    text = [lab.title, lab.summary, lab.domain, lab.difficulty, lab.duration, ...(lab.variants?.map(({ language }) => language) ?? [lab.language]), ...lab.stack].join(' ');
  }
  const searchable = text.toLowerCase();
  return terms.every(term => searchable.includes(term));
}

function CatalogRow({ lab, languageFilter, active, busy, failure, health, passed, follow, openHash, start }: Pick<RowActions, 'active' | 'busy' | 'failure' | 'follow' | 'openHash'> & {
  lab: CatalogCard; languageFilter?: Language; health: Health | null; passed: boolean; start: (target: LabStart) => void;
}) {
  const [picked, setPicked] = useState<Language>();
  const variants = lab.kind === 'domain' ? lab.variants : undefined;
  const preferred = picked ?? languageFilter;
  const variant = lab.kind === 'domain' ? variants?.find(({ language }) => language === preferred) ?? lab : undefined;
  const target = { lab, language: variant?.language };
  const same = active && matchesLabStart(active, target) ? active : undefined;
  const rowKey = labStartKey(target);
  const rowFailure = failure?.key === rowKey ? failure : null;
  const setup = same || rowFailure ? null : setupNotice(health, variant?.runtime);
  const supported = variants?.map(({ language }) => language);
  const tools = lab.kind === 'domain'
    ? [...new Set(supported ? lab.stack.filter(tool => !supported.some(language => language === tool)) : [lab.language, ...lab.stack])].join(' · ')
    : '';
  return <article className="practice-row">
    <div className="practice-row-copy">
      {lab.kind === 'domain' && <p className="practice-context">{lab.domain}{isGoLesson(lab) && ` · Lesson ${lab.lesson.order}`}</p>}
      <h2>{lab.title}</h2>
      {lab.kind === 'incident' ? <><p>{lab.alert}</p><p className="practice-impact"><strong>Impact:</strong> {lab.impact}</p></> :
        <><p>{lab.summary}</p>{supported && <p className="practice-tools">Languages: {supported.join(', ')}</p>}{tools && <p className="practice-tools">{tools}</p>}</>}
    </div>
    <div className="practice-row-meta">
      {lab.kind === 'domain' ? <span>{lab.difficulty}</span> : lab.severity && <span>{lab.severity}</span>}
      <span>{lab.duration}</span>
      {passed && <span className="practice-passed">Passed submission</span>}
    </div>
    <div className="practice-row-action">
      {variants && variants.length > 1 && <label className="practice-language">
        <span>Language<span className="sr-only"> for {lab.title}</span></span>
        <select value={variant?.language} disabled={!!busy} onChange={event => setPicked(variants.find(({ language }) => language === event.currentTarget.value)?.language)}>
          {variants.map(({ language }) => <option key={language}>{language}</option>)}
        </select>
      </label>}
      {same ? <a className="practice-action" href={openHash(same)} onClick={follow}>Return to workspace <ArrowUpRight size={14} /></a>
        : <button className="practice-action" disabled={!!busy} onClick={() => start(target)}>
          {busy === rowKey ? 'Opening…' : rowFailure && !rowFailure.active ? 'Retry start' : lab.kind === 'incident' ? 'Take incident' : 'Open lab'} <ArrowUpRight size={14} />
        </button>}
    </div>
    {rowFailure && <RowError failure={rowFailure} follow={follow} openHash={openHash} />}
    {setup && <div className="practice-row-error practice-setup-note"><span>{setup}</span><a className="practice-text-link" href="#environment" onClick={follow}>Setup in Environment <ArrowUpRight size={14} /></a></div>}
  </article>;
}

export default function Catalog({ browse, remembered, change, labs, attempts, active, health, error, retry, attemptsError, retryAttempts, busy, failure, follow, openHash, start }: RowActions & {
  browse: Browse; remembered: Browse; change: (next: Browse, replace?: boolean) => void;
  health: Health | null; error: string | null; retry: () => void; attemptsError: string | null; retryAttempts: () => void;
  start: (target: LabStart) => void;
}) {
  const incident = browse.page === 'incidents';
  const languageFilter = browse.page === 'domains' ? browse.language : undefined;
  const terms = browse.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = labs?.filter(lab => matches(lab, browse, terms)) ?? [];
  const goPath = browse.page === 'domains' && browse.path === 'go';
  if (goPath) visible.sort((a, b) => (isGoLesson(a) ? a.lesson.order : 0) - (isGoLesson(b) ? b.lesson.order : 0));
  const tools = useMemo(() => [...new Set(labs?.flatMap(lab => lab.kind === 'domain' ? lab.stack : []))].sort((a, b) => a.localeCompare(b)), [labs]);
  const lessonIds = useMemo(() => new Set(labs?.filter(isGoLesson).map(lab => lab.id)), [labs]);
  const submissions = useSubmissions(goPath && labs ? attempts : null, lessonIds);
  const passed = new Set(attempts?.filter(({ id }) => submissions.result?.get(id)?.passed).map(({ labId }) => labId));
  const noun = incident ? 'incident' : 'lab';
  return <main className="practice-page">
    <div className="practice-heading"><h1>Practice</h1><p>{incident ? 'Investigate from the alert. Find the cause in the workspace.' : 'Choose a skill to practice in a local workspace.'}</p></div>
    <nav className="practice-tabs" aria-label="Practice tabs">
      <a href={practiceHash(incident ? remembered : browse)} aria-current={!incident ? 'page' : undefined} onClick={follow}>Domain Labs</a>
      <a href={practiceHash(incident ? browse : remembered)} aria-current={incident ? 'page' : undefined} onClick={follow}>3 AM Incidents</a>
    </nav>
    <ActiveWorkspace {...{ active, labs, follow, openHash }} />
    {!incident && !active && labs && attempts?.length === 0 && <StartHere labs={labs} busy={!!busy} start={lab => start({ lab, language: lab.language })} />}
    <div className="practice-toolbar">
      <label className="practice-search"><Search size={16} aria-hidden="true" /><span className="sr-only">Search {incident ? 'incidents' : 'domain labs'}</span>
        <input type="search" value={browse.query} placeholder={incident ? 'Search incidents' : 'Search domain labs'}
          onChange={event => change({ ...browse, query: event.target.value }, true)} />
      </label>
      {browse.page === 'domains' && <Filters browse={browse} change={change} tools={tools} />}
      {labs && <span className="practice-count" role="status">{visible.length} {noun}{visible.length === 1 ? '' : 's'}</span>}
    </div>
    {goPath && labs && (attemptsError ? <ErrorNotice retry={retryAttempts}>{attemptsError}</ErrorNotice>
      : submissions.error ? <ErrorNotice retry={submissions.retry}>{submissions.error}</ErrorNotice>
      : <p className="practice-progress">{submissions.result
          ? `${passed.size} of ${lessonIds.size} lessons passed · Any lesson can be opened.`
          : 'Go path · Reading saved submission results…'}</p>)}
    {error && <ErrorNotice retry={retry}>{error}</ErrorNotice>}
    <section className="practice-list" aria-label={incident ? '3 AM incidents' : 'Domain labs'} aria-busy={!labs && !error}>
      {!labs && !error && <Empty>Loading {noun}s…</Empty>}
      {labs && !visible.length && <Empty>{terms.length || (browse.page === 'domains' && (browse.domain || browse.tool || browse.language || browse.path))
        ? `No ${noun}s match. Try a different search${incident ? '.' : ' or filter.'}`
        : `No ${noun}s available yet.`}</Empty>}
      {visible.map(lab => <CatalogRow key={`${lab.id}:${languageFilter ?? ''}`} {...{ lab, languageFilter, active, busy, failure, health, follow, openHash, start }}
        passed={goPath && passed.has(lab.id)} />)}
    </section>
  </main>;
}

const verdict: Record<CheckResult['status'], string> = {
  queued: 'Queued', running: 'Grading', passed: 'Passed', failed: 'Needs work', unavailable: 'Couldn’t grade',
};

export function AttemptHistory({ labs, attempts, active, busy, failure, follow, openHash, resume, error, retry, practice }: RowActions & {
  resume: (attempt: Attempt) => void; error: string | null; retry: () => void; practice: Browse;
}) {
  const submissions = useSubmissions(attempts);
  return <main className="practice-page">
    <div className="practice-heading"><h1>History</h1><p>Saved workspaces and their latest submission results.</p></div>
    <ActiveWorkspace {...{ active, labs, follow, openHash }} />
    {error && <ErrorNotice retry={retry}>{error}</ErrorNotice>}
    {submissions.error && <ErrorNotice retry={submissions.retry}>{submissions.error}</ErrorNotice>}
    <section className="practice-list" aria-label="Saved workspaces" aria-busy={!attempts && !error}>
      {!attempts && !error && <Empty>Loading saved workspaces…</Empty>}
      {attempts?.length === 0 && <div className="practice-history-empty"><Empty>No saved workspaces yet.</Empty><a className="practice-text-link" href={practiceHash(practice)} onClick={follow}>Go to Practice <ArrowUpRight size={14} /></a></div>}
      {attempts?.map(attempt => {
        const latest = submissions.result?.get(attempt.id)?.latest;
        const rowKey = `attempt:${attempt.id}`;
        const rowFailure = failure?.key === rowKey ? failure : null;
        return <article className="practice-row practice-history-row" key={attempt.id}>
          <div className="practice-row-copy"><h2>{labs?.find(lab => lab.id === attempt.labId)?.title ?? 'Saved workspace'}</h2>
            <p>{attempt.language && `${attempt.language} · `}<code>{attempt.id.slice(0, 8)}</code> · <time dateTime={attempt.updatedAt}>{time(attempt.updatedAt)}</time></p>
          </div>
          <div className="practice-row-meta"><span>Environment: {attemptStatus[attempt.status]}</span>
            <span>Submission: {latest ? verdict[latest.status] : submissions.error ? 'Unknown' : submissions.result ? 'None' : 'Loading…'}</span></div>
          <div className="practice-history-actions">
            <a className="practice-text-link" href={openHash(attempt)} onClick={follow}>{active?.id === attempt.id ? 'Return to workspace' : 'Open workspace'} <ArrowUpRight size={14} /></a>
            {!active && ['stopped', 'failed'].includes(attempt.status) && <button className="practice-action" disabled={!!busy} onClick={() => resume(attempt)}>{busy === rowKey ? 'Resuming…' : 'Resume'}</button>}
            {latest && <a className="practice-text-link" href={openHash(attempt, true)} onClick={follow}>View submission <ArrowUpRight size={14} /></a>}
          </div>
          {rowFailure && <RowError failure={rowFailure} follow={follow} openHash={openHash} />}
        </article>;
      })}
    </section>
  </main>;
}
