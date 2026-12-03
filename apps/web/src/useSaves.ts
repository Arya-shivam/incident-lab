import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from './api';
import type { WorkspaceFile } from '@incident-lab/shared';

// One serialized queue for files and notes. A successful older write never clears a newer edit.
export function useSaves(attemptId: string) {
  const pending = useRef(new Map<string, string>());
  const inFlight = useRef<Promise<void> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `/attempts/${encodeURIComponent(attemptId)}`;
  const flush = useCallback(async (): Promise<void> => {
    clearTimeout(timer.current);
    if (inFlight.current) {
      await inFlight.current;
      if (pending.current.size) return flush();
      return;
    }
    const run = async () => {
      setSaving(true);
      setError(null);
      try {
        while (pending.current.size) {
          const [key, content] = pending.current.entries().next().value!;
          if (key === '\0notes') await api(base, 'PATCH', { notes: content });
          else await api<WorkspaceFile>(`${base}/file`, 'PUT', { path: key, content });
          if (pending.current.get(key) === content) pending.current.delete(key);
          setRevision(value => value + 1);
        }
      } catch (cause) {
        const detail = `Save failed: ${errorMessage(cause)}. Your edits remain in this open workspace; retry before leaving.`;
        setError(detail);
        throw new Error(detail);
      } finally { setSaving(false); }
    };
    const promise = run();
    inFlight.current = promise;
    try { await promise; } finally { inFlight.current = null; }
  }, [base]);
  const queue = useCallback((key: string, value: string) => {
    pending.current.set(key, value);
    setRevision(current => current + 1);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void flush().catch(() => { /* flush exposes the exact error in the workspace. */ }); }, 700);
  }, [flush]);
  useEffect(() => {
    const preventLoss = (event: BeforeUnloadEvent) => {
      if (pending.current.size || inFlight.current) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', preventLoss);
    return () => { clearTimeout(timer.current); window.removeEventListener('beforeunload', preventLoss); };
  }, []);
  return { queue, flush, saving, error, dirty: pending.current.size > 0, revision };
}
