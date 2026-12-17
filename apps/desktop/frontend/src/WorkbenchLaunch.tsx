import {useEffect, useState} from 'react';
import {Button} from '@mantine/core';
import {ArrowUpRight, Square} from 'lucide-react';
import {Open, Start, Status, Stop} from '../bindings/incidentlab/desktop/internal/workbench/service';
import type {Credentials} from '../bindings/incidentlab/desktop/internal/workbench/models';

export default function WorkbenchLaunch({onStarted}: {onStarted?: () => void}) {
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [credentials, setCredentials] = useState<Credentials>();

  useEffect(() => {
    let active = true;
    void Status()
      .then(ready => {
        if (active) setRunning(ready);
      })
      .catch(() => {
        if (active) setRunning(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function launch() {
    setBusy(true);
    setError('');
    try {
      if (!credentials && !running) {
        const result = await Start();
        setRunning(true);
        onStarted?.();
        if (result.password) {
          setCredentials(result);
          return;
        }
      }
      await Open();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not open the workbench. Make sure Docker Desktop is running.');
    } finally {
      setBusy(false);
    }
  }

  async function stopWorkbench() {
    setStopping(true);
    setError('');
    try {
      await Stop();
      setRunning(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not stop the workbench.');
    } finally {
      setStopping(false);
    }
  }

  return (
    <section className="workbench-launch" aria-label="Full workbench">
      <div>
        <div className="workbench-title-row">
          <h2>Full Docker workbench</h2>
          <span className={`pill ${running ? 'pill-ok' : 'pill-muted'}`}>
            {running ? 'Running' : 'Stopped'}
          </span>
        </div>
        <p>Run real lab containers, use the live terminal, and submit fixes for grading. Your connected CLI subscription bridges in automatically.</p>
        {busy && <p role="status">Starting local services. The first build can take a few minutes.</p>}
        {error && <p role="alert">{error}</p>}
        {credentials && (
          <p>Save these first-run credentials: Email <code>{credentials.email}</code> · Password <code>{credentials.password}</code></p>
        )}
      </div>
      <div className="workbench-actions">
        {running && (
          <Button
            size="xs"
            variant="default"
            loading={stopping}
            leftSection={<Square size={12} />}
            onClick={() => void stopWorkbench()}
          >
            Stop services
          </Button>
        )}
        <Button size="xs" loading={busy} rightSection={<ArrowUpRight size={15} />} onClick={() => void launch()}>
          {credentials ? 'Continue to sign in' : running ? 'Open workbench' : 'Start workbench'}
        </Button>
      </div>
    </section>
  );
}
