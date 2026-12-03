import type { ReactNode } from 'react';

export function Mark() {
  return <svg viewBox="0 0 28 28" width="28" height="28" fill="none" aria-hidden="true"><path d="M5 8V4h18v20H5v-4M2 14h6l3-6 5 12 3-6h7" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>;
}
export function ErrorNotice({ children, retry }: { children: ReactNode; retry?: () => void }) {
  return <div className="error-notice" role="alert"><span className="error-dot" aria-hidden="true" /><div>{children}</div>{retry && <button onClick={retry}>Retry</button>}</div>;
}
export function Empty({ children }: { children: ReactNode }) { return <p className="empty-state">{children}</p>; }
export function time(value: string) { return new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
