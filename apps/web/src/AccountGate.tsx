import { useState, type FormEvent } from 'react';
import type { Session } from '@incident-lab/shared';
import { api, ApiError, errorMessage } from './api';
import { ErrorNotice } from './ui';

export default function AccountGate({ loading, error, notice, retry, onSignIn }: {
  loading: boolean; error: string | null; notice: string | null; retry: () => void; onSignIn: (session: Session) => void;
}) {
  const [pending, setPending] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setLoginError(null);
    try {
      const session = await api<Session>('/login', 'POST', {
        email: String(fields.get('email') ?? '').trim(), password: String(fields.get('password') ?? ''),
      });
      onSignIn(session);
    } catch (cause) {
      setLoginError(cause instanceof ApiError && cause.status === 401
        ? 'The email or password is incorrect.'
        : `Could not sign in: ${errorMessage(cause)}`);
    } finally {
      setPending(false);
    }
  };

  return <main className="practice-page account-page">
    <section className="account-panel" aria-labelledby="account-heading">
      <div className="practice-heading">
        <h1 id="account-heading">Sign in</h1>
        <p>Open your workspaces and saved evidence with your local Incident Lab account.</p>
      </div>
      {loading ? <p role="status" className="muted">Checking your session…</p>
        : error ? <ErrorNotice retry={retry}>{error}</ErrorNotice>
        : <>
            {notice && !loginError && <p className="account-notice muted" role="status">{notice}</p>}
            <form className="account-form" method="post" onSubmit={submit}>
              <label>Email<input name="email" type="email" autoComplete="username" autoCapitalize="none" required readOnly={pending} /></label>
              <label>Password<input name="password" type="password" autoComplete="current-password" required readOnly={pending} /></label>
              {loginError && <ErrorNotice>{loginError}</ErrorNotice>}
              <button className="primary-button" type="submit" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
            </form>
          </>}
    </section>
  </main>;
}
