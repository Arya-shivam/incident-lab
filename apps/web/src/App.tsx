import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { BookOpen, History, Settings2 } from 'lucide-react';
import type { Attempt, CatalogCard, Health, Lab, Session } from '@incident-lab/shared';
import { api, ApiError, errorMessage, onSessionUnauthorized } from './api';
import Catalog, { activeAttempt, AttemptHistory, labStartKey, matchesLabStart, type LabStart, type RowFailure } from './Catalog';
import {
  parsePracticeRoute, practiceHash, rememberedBrowse, rememberedPractice, rememberBrowse,
  type Browse, type Destination, type PracticeRoute,
} from './practiceRouting';
import AccountGate from './AccountGate';
import { Empty, ErrorNotice, Mark } from './ui';
import Workspace from './Workspace';
import './practice.css';

type Location = { route: PracticeRoute; hash: string; index: number };
type NavigationGuard = (name: string, action: () => Promise<void>) => Promise<boolean>;
const indexKey = 'incidentLabIndex';

function locationIndex(): number | undefined {
  const index: unknown = window.history.state?.[indexKey];
  return typeof index === 'number' && Number.isInteger(index) ? index : undefined;
}

function initialLocation(): Location {
  const route = parsePracticeRoute(window.location.hash);
  return { route, hash: practiceHash(route), index: locationIndex() ?? 0 };
}

function usePracticeNavigation() {
  const [location, setLocation] = useState(initialLocation);
  const current = useRef(location);
  const guard = useRef<NavigationGuard | null>(null);
  const checking = useRef(false);
  const restoring = useRef(false);
  const mounted = useRef(false);
  const offsets = useRef(new Map<string, number>());

  const registerNavigationGuard = useCallback((check: NavigationGuard) => {
    guard.current = check;
    return () => { if (guard.current === check) guard.current = null; };
  }, []);

  const commit = useCallback((next: Location) => {
    const previous = current.current;
    if (previous.route.page !== 'attempt' && previous.index !== next.index) offsets.current.set(previous.hash, window.scrollY);
    current.current = next;
    if (next.route.page === 'domains' || next.route.page === 'incidents') rememberBrowse(next.route);
    setLocation(next);
  }, []);

  const atCurrentLocation = useCallback(() => {
    const { hash, index } = current.current;
    return window.location.hash === hash && locationIndex() === index;
  }, []);

  const adoptBrowserLocation = useCallback(() => {
    const route = parsePracticeRoute(window.location.hash);
    const hash = practiceHash(route);
    const index = locationIndex() ?? current.current.index + 1;
    if (hash !== window.location.hash || locationIndex() === undefined) {
      window.history.replaceState({ [indexKey]: index }, '', hash);
    }
    commit({ route, hash, index });
  }, [commit]);

  const restoreLocation = useCallback(() => {
    if (atCurrentLocation()) return;
    const { hash, index } = current.current;
    const browserIndex = locationIndex();
    if (browserIndex !== undefined && browserIndex !== index) {
      restoring.current = true;
      window.history.go(index - browserIndex);
    } else {
      window.history.replaceState({ [indexKey]: index }, '', hash);
    }
  }, [atCurrentLocation]);

  const afterSave = useCallback(async (name: string, action: () => void | Promise<void>) => {
    if (!mounted.current || checking.current || restoring.current) return false;
    checking.current = true;
    let completed = false;
    try {
      const save = guard.current;
      if (save) completed = await save(name, async () => {
        if (mounted.current) await action();
      });
      else { await action(); completed = true; }
      return completed;
    } finally {
      checking.current = false;
      if (!completed && mounted.current) restoreLocation();
    }
  }, [restoreLocation]);

  const writeRoute = useCallback((route: PracticeRoute, replace = false) => {
    const hash = practiceHash(route);
    const previous = current.current;
    if (hash === previous.hash) return;
    const index = previous.index + (replace ? 0 : 1);
    if (replace) window.history.replaceState({ [indexKey]: index }, '', hash);
    else {
      window.history.pushState({ [indexKey]: index }, '', hash);
      if (previous.route.page === route.page && route.page !== 'attempt' && !offsets.current.has(hash)) {
        offsets.current.set(hash, window.scrollY);
      }
    }
    commit({ route, hash, index });
  }, [commit]);

  const navigate = useCallback((route: PracticeRoute, replace = false) => {
    if (practiceHash(route) === current.current.hash) return;
    void afterSave('Leave workspace', () => {
      if (!atCurrentLocation()) adoptBrowserLocation();
      else writeRoute(route, replace);
    });
  }, [afterSave, atCurrentLocation, adoptBrowserLocation, writeRoute]);

  useLayoutEffect(() => {
    mounted.current = true;
    const { hash, index, route } = current.current;
    window.history.replaceState({ [indexKey]: index }, '', hash);
    if (route.page === 'domains' || route.page === 'incidents') rememberBrowse(route);
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    const onLocation = () => {
      if (atCurrentLocation()) { restoring.current = false; return; }
      void afterSave('Leave workspace', () => { if (!atCurrentLocation()) adoptBrowserLocation(); });
    };
    window.addEventListener('popstate', onLocation);
    window.addEventListener('hashchange', onLocation);
    return () => {
      mounted.current = false;
      window.removeEventListener('popstate', onLocation);
      window.removeEventListener('hashchange', onLocation);
      window.history.scrollRestoration = previousRestoration;
    };
  }, [afterSave, atCurrentLocation, adoptBrowserLocation]);

  useLayoutEffect(() => {
    // Search replaces the current entry; typing must not reset scroll.
    window.scrollTo(0, offsets.current.get(current.current.hash) ?? 0);
  }, [location.index]);

  const follow = useCallback((event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    navigate(parsePracticeRoute(event.currentTarget.hash));
  }, [navigate]);

  return { location, current, navigate, writeRoute, follow, registerNavigationGuard, afterSave };
}

type ReadinessResource<T> = { data: T | null; error: string | null; loading: boolean; refresh: () => Promise<T | null> };

function useResource<T>(path: string, description: string, autoLoad = true) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(null);
    try {
      const result = await api<T>(path, 'GET', undefined, controller.signal);
      if (controller.signal.aborted) return null;
      setData(result);
      return result;
    } catch (cause) {
      if (!controller.signal.aborted) setError(`${description}: ${errorMessage(cause)}`);
      return null;
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [path, description]);
  useEffect(() => {
    if (autoLoad) void refresh();
    return () => request.current?.abort();
  }, [autoLoad, refresh]);
  return { data, setData, error, loading, refresh };
}

function useWorkspace(id: string | null) {
  const [detail, setDetail] = useState<{ attempt: Attempt; lab: Lab } | null>(null);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!id) { setDetail(null); setError(null); return; }
    const controller = new AbortController();
    setError(null);
    const load = async () => {
      try {
        const path = `/attempts/${encodeURIComponent(id)}`;
        const [attempt, lab] = await Promise.all([
          api<Attempt>(path, 'GET', undefined, controller.signal),
          api<Lab>(`${path}/lab`, 'GET', undefined, controller.signal),
        ]);
        if (!controller.signal.aborted) setDetail({ attempt, lab });
      } catch (cause) {
        if (!controller.signal.aborted) setError({ id, message: `Could not open workspace: ${errorMessage(cause)}` });
      }
    };
    void load();
    return () => controller.abort();
  }, [id, revision]);
  return {
    detail: detail?.attempt.id === id ? detail : null,
    error: error?.id === id ? error.message : null,
    retry: () => setRevision(value => value + 1),
  };
}

const readiness: { key: keyof Health; name: string; instruction: string; command?: string }[] = [
  { key: 'docker', name: 'Docker', instruction: 'Start Docker Desktop (Linux containers) or Docker Engine.' },
  { key: 'database', name: 'Postgres', instruction: 'Start the project database.', command: 'docker compose up -d postgres' },
  { key: 'redis', name: 'Redis', instruction: 'Start the project queue.', command: 'docker compose up -d redis' },
  { key: 'runtimeImage', name: 'Base runtime image', instruction: 'Build the base image from the project root.', command: 'docker build -t incident-lab-runtime:local runtime' },
  { key: 'goRuntimeImage', name: 'Go runtime image', instruction: 'Build the Go image from the project root.', command: 'docker build -f runtime/Go.Dockerfile -t incident-lab-go:local runtime' },
  { key: 'pythonRuntimeImage', name: 'Python runtime image', instruction: 'Build the Python image from the project root.', command: 'docker build -f runtime/Python.Dockerfile -t incident-lab-python:local runtime' },
  { key: 'clusterControllerImage', name: 'Cluster controller image', instruction: 'Build Kubernetes tooling from the project root.', command: 'docker build -f runtime/controller.Dockerfile -t incident-lab-controller:local runtime' },
];

function Environment({ health, session }: {
  health: ReadinessResource<Health>; session: ReadinessResource<Session>;
}) {
  return <main className="practice-page">
    <div className="practice-heading"><h1>Environment</h1><p>Local services, runtime images, and assistant configuration.</p></div>
    <section className="practice-environment" aria-labelledby="environment-readiness">
      <div className="practice-environment-heading"><h2 id="environment-readiness">Local readiness</h2>
        <button className="practice-action" onClick={() => void health.refresh()} disabled={health.loading}>{health.loading ? 'Checking…' : 'Refresh readiness'}</button></div>
      {health.error && <ErrorNotice>{health.error}{health.data && ' Showing last known readiness.'}</ErrorNotice>}
      {!health.data && !health.error && <Empty>Inspecting the local environment…</Empty>}
      {!health.data && health.error && <p className="muted">Start the local API from the project root with <code>npm run dev</code>, then refresh readiness.</p>}
      {health.data && <dl className="practice-readiness">
        {readiness.map(({ key, name, instruction, command }) => {
          const ready = health.data?.[key];
          return <div key={key}><dt>{name}</dt><dd><span className={ready ? '' : 'practice-unavailable'}>{ready ? 'Ready' : 'Unavailable'}</span>
            {!ready && <p>{instruction}{command && <code>{command}</code>}</p>}</dd></div>;
        })}
      </dl>}
    </section>
    <section className="practice-environment" aria-labelledby="environment-ai">
      <div className="practice-environment-heading"><h2 id="environment-ai">Read-only AI assistant</h2>
        <button className="practice-action" onClick={() => void session.refresh()} disabled={session.loading}>{session.loading ? 'Loading…' : 'Reload configuration'}</button></div>
      {session.error && <ErrorNotice>{session.error}</ErrorNotice>}
      <dl className="practice-readiness">
        <div><dt>Connection</dt><dd>{session.data ? session.data.aiConfigured ? 'Configured' : 'Not configured' : session.loading ? 'Loading…' : 'API unavailable'}</dd></div>
        <div><dt>Model</dt><dd>{session.data?.aiModel || 'Not supplied by API'}</dd></div>
      </dl>
      <p>The assistant can inspect files and evidence, but cannot edit files or run commands. It is optional.</p>
      <p className="muted">Change AI settings in the project <code>.env</code> and restart the local API. Credentials stay on the server.</p>
    </section>
  </main>;
}

function AppShell({ section, navigation, workspace, account, children }: {
  section: string; navigation?: ReactNode; workspace?: boolean; account?: ReactNode; children: ReactNode;
}) {
  const Rail = navigation ? 'nav' : 'div';
  return <div className={`app-shell${workspace ? ' with-workspace' : ''}${navigation ? '' : ' account-gate-shell'}`}>
    <Rail className="nav-rail" aria-label={navigation ? 'Main navigation' : undefined}>
      <div className="rail-mark" title="Incident Lab"><Mark /></div>
      {navigation}
    </Rail>
    <div className="app-body">
      <header className="product-header">
        {!navigation && <span className="account-mobile-mark"><Mark /></span>}
        <span className="wordmark">Incident Lab</span>
        <span className="header-divider" aria-hidden="true">/</span>
        <span className="header-section muted">{section}</span>
        <div className="product-header-end"><span className="header-local">Your machine. Your evidence.</span>{account}</div>
      </header>
      {children}
    </div>
  </div>;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const accountEvents = useRef<BroadcastChannel | null>(null);

  const updateSession = useCallback((next: Session | null, message: string | null = null) => {
    request.current?.abort();
    setSession(next);
    setError(null);
    setNotice(message);
    setLoading(false);
  }, []);
  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(null);
    try {
      const result = await api<Session>('/session', 'GET', undefined, controller.signal);
      if (controller.signal.aborted) return null;
      setSession(result);
      setNotice(null);
      return result;
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (cause instanceof ApiError && cause.status === 401) setSession(null);
        else setError(`Could not connect to the local API: ${errorMessage(cause)}`);
      }
      return null;
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);
  const email = session?.email;
  useLayoutEffect(() => {
    if (email) return onSessionUnauthorized(() => updateSession(null, 'Your session ended. Sign in again to continue.'));
  }, [email, updateSession]);
  useEffect(() => {
    void refresh();
    return () => request.current?.abort();
  }, [refresh]);
  useEffect(() => {
    const channel = new BroadcastChannel('incident-lab-account');
    accountEvents.current = channel;
    channel.onmessage = ({ data }) => {
      if (data === 'signed-out') updateSession(null, 'You’re signed out.');
      if (data === 'signed-in') {
        updateSession(null);
        void refresh();
      }
    };
    return () => { accountEvents.current = null; channel.close(); };
  }, [refresh, updateSession]);

  if (session) return <AccountWorkbench key={session.email} session={{ data: session, loading, error, refresh }}
    onSignOut={() => {
      updateSession(null, 'You’re signed out.');
      accountEvents.current?.postMessage('signed-out');
    }} />;
  return <AppShell section="Account">
    <AccountGate loading={loading} error={error} notice={notice} retry={() => void refresh()} onSignIn={next => {
      updateSession(next);
      accountEvents.current?.postMessage('signed-in');
    }} />
  </AppShell>;
}

function AccountWorkbench({ session, onSignOut }: {
  session: ReadinessResource<Session> & { data: Session }; onSignOut: () => void;
}) {
  const { location, current, navigate, writeRoute, follow, registerNavigationGuard, afterSave } = usePracticeNavigation();
  const { route } = location;
  const lifetime = useRef<AbortController | null>(null);
  const catalog = useResource<CatalogCard[]>('/labs', 'Could not load the practice catalog');
  const attempts = useResource<Attempt[]>('/attempts', 'Could not load saved workspaces', false);
  const health = useResource<Health>('/health', 'Could not inspect the local environment');
  const workspace = useWorkspace(route.page === 'attempt' ? route.id : null);
  const [busy, setBusy] = useState<string | null>(null);
  const mutation = useRef(false);
  const [failure, setFailure] = useState<RowFailure | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const active = activeAttempt(attempts.data);
  const transitioning = active?.status === 'provisioning' || active?.status === 'stopping';

  useLayoutEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (route.page !== 'attempt') void attempts.refresh();
  }, [route.page, attempts.refresh]);
  useEffect(() => {
    if (route.page === 'attempt' || !transitioning) return;
    const timer = window.setTimeout(() => void attempts.refresh(), 2500);
    return () => clearTimeout(timer);
  }, [route.page, transitioning, attempts.refresh, attempts.data]);

  const browse = route.page === 'domains' || route.page === 'incidents' ? route : null;
  const lastPractice = useRef<Browse | null>(null);
  const practice = browse ?? (lastPractice.current ??= rememberedPractice());
  useLayoutEffect(() => { if (browse) lastPractice.current = browse; }, [browse]);
  const backTo: Destination = route.page === 'attempt' ? route.backTo ?? practice : route;
  const openHash = (attempt: Attempt, review?: true) => practiceHash({ page: 'attempt', id: attempt.id, backTo, review });

  const leave = async () => {
    const from = current.current.route;
    if (from.page === 'attempt') writeRoute(from.backTo ?? practice, !from.backTo);
  };

  const signOut = async () => {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || signingOut) return;
    setSigningOut(true);
    setSignOutError(null);
    try {
      const completed = await afterSave('Sign out', async () => {
        await api('/logout', 'POST', undefined, signal);
        if (!signal.aborted) onSignOut();
      });
      if (!completed && !signal.aborted) {
        setSignOutError('Could not sign out. Finish the current workspace action or resolve its save error, then try again.');
      }
    } catch (cause) {
      if (!signal.aborted && !(cause instanceof ApiError && cause.status === 401)) {
        setSignOutError(`Could not sign out: ${errorMessage(cause)}`);
      }
    } finally { if (!signal.aborted) setSigningOut(false); }
  };

  const launch = async (target: LabStart | { attempt: Attempt }) => {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || mutation.current || signingOut) return;
    mutation.current = true;
    const starting = 'lab' in target;
    const key = starting ? labStartKey(target) : `attempt:${target.attempt.id}`;
    const origin = current.current;
    setBusy(key);
    setFailure(null);
    const open = (next: Attempt) => {
      if (signal.aborted) return;
      const now = current.current;
      if (now.index === origin.index && now.route.page === origin.route.page && now.route.page !== 'attempt') {
        navigate({ page: 'attempt', id: next.id, backTo: now.route });
      }
    };
    try {
      const next = starting
        ? await api<Attempt>('/attempts', 'POST', { labId: target.lab.id, language: target.language }, signal)
        : await api<Attempt>(`/attempts/${encodeURIComponent(target.attempt.id)}/resume`, 'POST', undefined, signal);
      if (signal.aborted) return;
      attempts.setData(previous => [next, ...(previous ?? []).filter(attempt => attempt.id !== next.id)]);
      open(next);
    } catch (cause) {
      if (signal.aborted || (cause instanceof ApiError && cause.status === 401)) return;
      const status = cause instanceof ApiError ? cause.status : undefined;
      if (status === 409) {
        const existing = activeAttempt(await attempts.refresh());
        if (signal.aborted) return;
        if (existing && (starting ? matchesLabStart(existing, target) : existing.id === target.attempt.id)) {
          open(existing);
        } else if (existing) {
          const message = starting && target.lab.kind === 'domain' && existing.labId === target.lab.id
            ? `This lab is active in ${existing.language ?? target.lab.language}. Stop that workspace and wait for it to finish before opening ${target.language ?? target.lab.language}.`
            : 'Another workspace holds the active slot. Stop it explicitly and wait for it to finish before trying again.';
          setFailure({ key, active: existing, message });
        } else {
          setFailure({ key, message: 'The active slot changed or could not be confirmed. Retry to check again.' });
        }
      } else {
        const setup = status === undefined || (typeof status === 'number' && status >= 500);
        const description = starting && target.lab.kind === 'incident'
          ? 'Could not start this incident. Check Environment, then retry.'
          : `Could not ${starting ? 'start this lab' : 'resume this workspace'}: ${errorMessage(cause)}`;
        setFailure({ key, message: description, setup: setup || (starting && target.lab.kind === 'incident') });
        if (setup) { void health.refresh(); void attempts.refresh(); }
      }
    } finally {
      mutation.current = false;
      setBusy(null);
    }
  };

  const visibleFailure = failure?.active && failure.active.id !== active?.id ? null : failure;
  const rowActions = { labs: catalog.data, attempts: attempts.data, active, busy, failure: visibleFailure, follow, openHash };
  const section = route.page === 'attempt' ? 'Investigation workspace'
    : route.page === 'environment' ? 'Environment' : route.page === 'history' ? 'History' : 'Local practice';
  const workspaceMounted = route.page === 'attempt' && !!workspace.detail;

  const navigation = <>
    <a className="practice-rail-link" href={practiceHash(practice)} onClick={follow} aria-current={browse ? 'page' : undefined} aria-label="Practice" title="Practice"><BookOpen size={19} aria-hidden="true" /><span>Practice</span></a>
    <a className="practice-rail-link" href="#history" onClick={follow} aria-current={route.page === 'history' ? 'page' : undefined} aria-label="History" title="History"><History size={19} aria-hidden="true" /><span>History</span></a>
    <a className="practice-rail-link rail-settings" href="#environment" onClick={follow} aria-current={route.page === 'environment' ? 'page' : undefined} aria-label="Environment" title="Environment"><Settings2 size={19} aria-hidden="true" /><span>Environment</span></a>
  </>;
  const account = <div className="header-account">
    <span className="account-email muted" title={session.data.email}>{session.data.email}</span>
    <button className="account-sign-out" type="button" disabled={signingOut} onClick={() => void signOut()}>{signingOut ? 'Signing out…' : 'Sign out'}</button>
    {signOutError && <div className="account-sign-out-error"><ErrorNotice>{signOutError}</ErrorNotice></div>}
  </div>;
  return <AppShell section={section} workspace={workspaceMounted} navigation={navigation} account={account}>
    {route.page === 'attempt' ? workspace.detail
      ? <Workspace key={route.id} initialAttempt={workspace.detail.attempt} lab={workspace.detail.lab} session={session.data}
          leave={leave} registerNavigationGuard={registerNavigationGuard} initialReview={route.review} />
      : <main className="practice-page"><h1>Workspace</h1>
          {workspace.error && <ErrorNotice retry={workspace.retry}>{workspace.error}</ErrorNotice>}
          {!workspace.error && <Empty>Opening workspace…</Empty>}
          <a className="practice-text-link" href={practiceHash(backTo)} onClick={follow}>Back to {backTo.page === 'history' ? 'History' : backTo.page === 'environment' ? 'Environment' : 'Practice'}</a>
        </main>
      : route.page === 'environment' ? <Environment {...{ health, session }} />
      : route.page === 'history' ? <AttemptHistory {...rowActions} error={attempts.error} retry={() => void attempts.refresh()} resume={attempt => void launch({ attempt })} practice={practice} />
      : <Catalog {...rowActions} browse={route} remembered={rememberedBrowse(route.page === 'domains' ? 'incidents' : 'domains')} change={navigate}
          health={health.error ? null : health.data} error={catalog.error} retry={() => void catalog.refresh()} attemptsError={attempts.error}
          retryAttempts={() => void attempts.refresh()} start={target => void launch(target)} />}
  </AppShell>;
}
