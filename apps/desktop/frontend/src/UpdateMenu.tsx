import {useEffect, useState} from 'react';
import {ActionIcon, Button, Popover} from '@mantine/core';
import {ArrowDownToLine} from 'lucide-react';
import {Check, Install} from '../bindings/incidentlab/desktop/internal/update/service';
import type {Status} from '../bindings/incidentlab/desktop/internal/update/models';

export default function UpdateMenu({onOpenSettings}: {onOpenSettings?: () => void}) {
  const [status, setStatus] = useState<Status>();
  const [error, setError] = useState('');
  const [installing, setInstalling] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let active = true;
    const poll = () => {
      void Check().then(result => {
        if (active) {
          setStatus(result);
          setError('');
        }
      }).catch(() => {
        // Background checks should leave offline practice uninterrupted.
      });
    };
    poll();
    const timer = window.setInterval(poll, 5 * 60 * 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  async function checkNow() {
    setChecking(true);
    setError('');
    try {
      setStatus(await Check());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not check for updates.');
    } finally {
      setChecking(false);
    }
  }

  async function install() {
    setInstalling(true);
    setError('');
    try {
      await Install();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not install the update.');
      setInstalling(false);
    }
  }

  const isLocalDev = status?.current === '0';
  const showDot = Boolean(status?.available && !isLocalDev);

  return (
    <Popover position="bottom-end" width={290} shadow="md" trapFocus>
      <Popover.Target>
        <ActionIcon
          className="update-control"
          variant="subtle"
          color="gray"
          aria-label={showDot ? 'Updates available' : 'Updates'}
          title="Updates"
        >
          <ArrowDownToLine size={17} />
          {showDot && <span className="update-dot" aria-hidden="true" />}
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown className="update-panel">
        <strong>Desktop updates</strong>
        <p role="status">
          {installing ? 'Downloading and verifying update…' : isLocalDev
            ? (status?.available
                ? 'Local dev build (newer than or ahead of published Build ' + status.version + '). Wait for CI to publish a newer release before updating.'
                : 'Local dev build. No published update found.')
            : status?.available
              ? 'Build ' + status.version + ' is ready to install.'
              : status ? 'Build ' + status.current + ' is up to date.'
                : 'Check GitHub for a published build.'}
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="update-panel-actions">
          {status?.available && !isLocalDev ? (
            <Button size="xs" loading={installing} onClick={() => void install()}>Install and restart</Button>
          ) : (
            <Button size="xs" variant="default" loading={checking} onClick={() => void checkNow()}>Check for updates</Button>
          )}
          {onOpenSettings && (
            <button type="button" className="text-button" onClick={onOpenSettings}>
              Update settings
            </button>
          )}
        </div>
      </Popover.Dropdown>
    </Popover>
  );
}
