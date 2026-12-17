import {useEffect, useState} from 'react';
import {Button} from '@mantine/core';
import {
  ArrowDownToLine,
  CheckCircle2,
  Cpu,
  Database,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  DetectCLIs,
  GetConfig,
  SaveConfig,
  TestConnection,
} from '../bindings/incidentlab/desktop/internal/ai/service';
import type {CLIDetection, Config, TestResult} from '../bindings/incidentlab/desktop/internal/ai/models';
import {DetectRuntimes} from '../bindings/incidentlab/desktop/internal/runner/service';
import type {RuntimeStatus} from '../bindings/incidentlab/desktop/internal/runner/models';
import {ClearActivity, GetStorageInfo} from '../bindings/incidentlab/desktop/internal/store/service';
import type {StorageInfo} from '../bindings/incidentlab/desktop/internal/store/models';
import {Check, Install} from '../bindings/incidentlab/desktop/internal/update/service';
import type {Status} from '../bindings/incidentlab/desktop/internal/update/models';
import WorkbenchLaunch from './WorkbenchLaunch';

function formatBytes(bytes: number) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function SettingsView({
  onConfigSaved,
  onDataChanged,
}: {
  onConfigSaved: (config: Config) => void;
  onDataChanged: () => void;
}) {
  const [clis, setClis] = useState<CLIDetection[]>([]);
  const [runtimes, setRuntimes] = useState<RuntimeStatus[]>([]);
  const [detecting, setDetecting] = useState(true);
  const [config, setConfig] = useState<Config>({
    provider: 'none',
    model: '',
    customPath: '',
    apiBaseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    apiKeySet: false,
  });
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [saveError, setSaveError] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  const [updateStatus, setUpdateStatus] = useState<Status | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateError, setUpdateError] = useState('');

  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [clearing, setClearing] = useState(false);

  async function refreshAll() {
    setDetecting(true);
    try {
      const [detectedCLIs, detectedRuntimes, currentCfg, storageInfo] = await Promise.all([
        DetectCLIs(),
        DetectRuntimes(),
        GetConfig(),
        GetStorageInfo(),
      ]);
      setClis(detectedCLIs ?? []);
      setRuntimes(detectedRuntimes ?? []);
      setConfig(currentCfg);
      setStorage(storageInfo);
    } finally {
      setDetecting(false);
    }
  }

  useEffect(() => {
    void refreshAll();
    void Check()
      .then(result => setUpdateStatus(result))
      .catch(() => {
        // Offline check should not fail settings load.
      });
  }, []);

  async function handleSave(nextConfig: Config = config) {
    setSaving(true);
    setSaveError('');
    setSaveNotice('');
    try {
      const saved = await SaveConfig(nextConfig);
      setConfig(saved);
      onConfigSaved(saved);
      onDataChanged();
      setSaveNotice('Settings saved locally.');
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    setSaveError('');
    try {
      const result = await TestConnection(config);
      setTestResult(result);
    } catch (cause) {
      setTestResult({
        ok: false,
        provider: config.provider,
        reply: '',
        latencyMs: 0,
        error: cause instanceof Error ? cause.message : 'Connection test failed.',
      });
    } finally {
      setTesting(false);
    }
  }

  async function checkUpdates() {
    setCheckingUpdate(true);
    setUpdateError('');
    try {
      setUpdateStatus(await Check());
    } catch (cause) {
      setUpdateError(cause instanceof Error ? cause.message : 'Could not check GitHub for updates.');
    } finally {
      setCheckingUpdate(false);
    }
  }

  async function installUpdate() {
    setInstallingUpdate(true);
    setUpdateError('');
    try {
      await Install();
    } catch (cause) {
      setUpdateError(cause instanceof Error ? cause.message : 'Could not install update.');
      setInstallingUpdate(false);
    }
  }

  async function clearActivity() {
    setClearing(true);
    try {
      await ClearActivity();
      setStorage(await GetStorageInfo());
      onDataChanged();
    } finally {
      setClearing(false);
    }
  }

  const isCLI = config.provider === 'claude-cli' || config.provider === 'codex-cli' || config.provider === 'gemini-cli';

  return (
    <div className="settings-page">
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="muted">Connect your AI CLI subscription (no API key needed), check installed languages, manage updates, and inspect local SQLite data.</p>
        </div>
      </div>

      <section className="settings-card" aria-labelledby="settings-ai-title">
        <div className="settings-card-head">
          <div>
            <h2 id="settings-ai-title"><Terminal size={16} /> AI Assistant Provider</h2>
            <p className="muted">Use your existing CLI subscription directly on this machine, or fall back to an API key.</p>
          </div>
          <Button
            size="xs"
            variant="default"
            loading={detecting}
            leftSection={<RefreshCw size={13} />}
            onClick={() => void refreshAll()}
          >
            Refresh detection
          </Button>
        </div>

        <div className="provider-grid" role="radiogroup" aria-label="AI provider">
          {clis.map(cli => {
            const selected = config.provider === cli.id;
            const statusClass = cli.loggedIn ? 'pill-ok' : cli.installed ? 'pill-warn' : 'pill-muted';
            const statusText = cli.loggedIn ? 'Connected' : cli.installed ? 'Login needed' : 'Not installed';
            return (
              <button
                key={cli.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`provider-tile${selected ? ' selected' : ''}`}
                onClick={() => {
                  const next = {...config, provider: cli.id};
                  setConfig(next);
                  setTestResult(null);
                  setSaveNotice('');
                }}
              >
                <div className="provider-tile-top">
                  <strong>{cli.name}</strong>
                  <span className={`pill ${statusClass}`}>{statusText}</span>
                </div>
                <p className="provider-account">
                  {cli.account || (cli.installed ? cli.version || 'Installed' : 'Not detected on PATH')}
                </p>
                <p className="provider-detail">{cli.detail}</p>
                {cli.path && <code className="provider-path">{cli.path}</code>}
              </button>
            );
          })}

          <button
            type="button"
            role="radio"
            aria-checked={config.provider === 'api-key'}
            className={`provider-tile${config.provider === 'api-key' ? ' selected' : ''}`}
            onClick={() => {
              setConfig({...config, provider: 'api-key'});
              setTestResult(null);
              setSaveNotice('');
            }}
          >
            <div className="provider-tile-top">
              <strong><KeyRound size={14} /> API Key (OpenAI-compatible)</strong>
              <span className={`pill ${config.apiKeySet ? 'pill-ok' : 'pill-muted'}`}>
                {config.apiKeySet ? 'Key saved' : 'Optional'}
              </span>
            </div>
            <p className="provider-account">OpenAI, OpenRouter, Ollama, or LM Studio</p>
            <p className="provider-detail">Use an API key or local OpenAI-compatible server instead of a CLI subscription.</p>
          </button>
        </div>

        {isCLI && (
          <div className="settings-fields">
            <label>
              <span>Model override <small>(optional — leave blank for CLI default)</small></span>
              <input
                type="text"
                value={config.model}
                placeholder={config.provider === 'claude-cli' ? 'e.g. sonnet or opus' : config.provider === 'codex-cli' ? 'e.g. gpt-5.4-mini' : 'e.g. gemini-2.5-pro'}
                onChange={e => setConfig({...config, model: e.target.value})}
              />
            </label>
            <label>
              <span>Custom CLI binary path <small>(optional — auto-detected by default)</small></span>
              <input
                type="text"
                value={config.customPath}
                placeholder="Leave blank to use auto-detected path"
                onChange={e => setConfig({...config, customPath: e.target.value})}
              />
            </label>
          </div>
        )}

        {config.provider === 'api-key' && (
          <div className="settings-fields">
            <label>
              <span>Base URL</span>
              <input
                type="text"
                value={config.apiBaseUrl}
                placeholder="https://api.openai.com/v1"
                onChange={e => setConfig({...config, apiBaseUrl: e.target.value})}
              />
            </label>
            <label>
              <span>Model</span>
              <input
                type="text"
                value={config.model}
                placeholder="gpt-4.1-mini"
                onChange={e => setConfig({...config, model: e.target.value})}
              />
            </label>
            <label>
              <span>API Key {config.apiKeySet && <small>(saved — leave blank to keep existing key)</small>}</span>
              <input
                type="password"
                value={config.apiKey}
                placeholder={config.apiKeySet ? '••••••••••••••••' : 'sk-...'}
                onChange={e => setConfig({...config, apiKey: e.target.value})}
              />
            </label>
          </div>
        )}

        <div className="settings-actions">
          <Button size="xs" loading={saving} onClick={() => void handleSave()}>
            Save AI settings
          </Button>
          {config.provider !== 'none' && (
            <Button
              size="xs"
              variant="default"
              loading={testing}
              leftSection={<Zap size={13} />}
              onClick={() => void handleTest()}
            >
              Test connection
            </Button>
          )}
          {config.provider !== 'none' && (
            <button
              type="button"
              className="text-button"
              onClick={() => void handleSave({...config, provider: 'none'})}
            >
              Disable AI
            </button>
          )}
        </div>

        {saveNotice && (
          <p className="inline-ok" role="status"><CheckCircle2 size={14} /> {saveNotice}</p>
        )}
        {saveError && <p className="inline-error" role="alert">{saveError}</p>}
        {testResult && (
          <div className={`test-result ${testResult.ok ? 'test-ok' : 'test-fail'}`} role="status">
            {testResult.ok ? (
              <>
                <strong>Connected ({testResult.latencyMs} ms)</strong>
                <span>Reply: {testResult.reply}</span>
              </>
            ) : (
              <>
                <strong>Connection test failed</strong>
                <span>{testResult.error}</span>
              </>
            )}
          </div>
        )}
      </section>

      <section className="settings-card" aria-labelledby="settings-runtimes-title">
        <div className="settings-card-head">
          <div>
            <h2 id="settings-runtimes-title"><Cpu size={16} /> Local Runtimes &amp; Docker</h2>
            <p className="muted">Standalone coding and LLD exercises run directly with installed languages — Docker is only needed for Postgres, Redis, or Kubernetes labs.</p>
          </div>
        </div>

        <div className="runtime-grid">
          {runtimes.map(rt => (
            <div key={rt.id} className="runtime-tile">
              <div className="provider-tile-top">
                <strong>{rt.name}</strong>
                <span className={`pill ${rt.ready ? 'pill-ok' : rt.installed ? 'pill-warn' : 'pill-muted'}`}>
                  {rt.ready ? 'Ready locally' : rt.installed ? 'Stopped' : 'Not installed'}
                </span>
              </div>
              <p className="provider-account">{rt.version || (rt.installed ? 'Installed' : 'Not detected on PATH')}</p>
              <p className="provider-detail">{rt.detail}</p>
            </div>
          ))}
        </div>

        <WorkbenchLaunch onStarted={onDataChanged} />
      </section>

      <section className="settings-card" aria-labelledby="settings-updates-title">
        <div className="settings-card-head">
          <div>
            <h2 id="settings-updates-title"><ArrowDownToLine size={16} /> App Updates</h2>
            <p className="muted">Signed in-place updates from GitHub Releases. Your SQLite data stays untouched across updates.</p>
          </div>
          <span className="pill pill-muted">
            <ShieldCheck size={12} /> Ed25519 verified
          </span>
        </div>

        <dl className="settings-kv">
          <div>
            <dt>Current build</dt>
            <dd>{updateStatus ? (updateStatus.current === '0' ? 'Local build (0)' : `Build ${updateStatus.current}`) : 'Checking…'}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>
              {installingUpdate
                ? 'Downloading and verifying signed update…'
                : updateStatus?.available
                  ? `Build ${updateStatus.version} is ready to install`
                  : updateStatus
                    ? (updateStatus.current === '0' ? 'Local dev build — checks GitHub Releases when published' : 'Up to date')
                    : 'Not checked yet'}
            </dd>
          </div>
          <div>
            <dt>Release source</dt>
            <dd><code>github.com/Arya-shivam/incident-lab/releases</code></dd>
          </div>
        </dl>

        {updateError && <p className="inline-error" role="alert">{updateError}</p>}

        <div className="settings-actions">
          {updateStatus?.available ? (
            <Button size="xs" loading={installingUpdate} onClick={() => void installUpdate()}>
              Install Build {updateStatus.version} and restart
            </Button>
          ) : (
            <Button size="xs" variant="default" loading={checkingUpdate} onClick={() => void checkUpdates()}>
              Check for updates
            </Button>
          )}
        </div>
      </section>

      <section className="settings-card" aria-labelledby="settings-data-title">
        <div className="settings-card-head">
          <div>
            <h2 id="settings-data-title"><Database size={16} /> Local User Data (SQLite)</h2>
            <p className="muted">All progress, saved code, notes, activity history, and AI settings are stored locally on your PC.</p>
          </div>
        </div>

        {storage && (
          <dl className="settings-kv">
            <div>
              <dt>Database file</dt>
              <dd><code className="db-path">{storage.path}</code></dd>
            </div>
            <div>
              <dt>Size</dt>
              <dd>{formatBytes(storage.sizeBytes)}</dd>
            </div>
            <div>
              <dt>Tracked data</dt>
              <dd>{storage.exercisesTracked} exercises · {storage.activityCount} activity events · {storage.messageCount} AI messages</dd>
            </div>
          </dl>
        )}

        <div className="settings-actions">
          <Button
            size="xs"
            variant="default"
            loading={clearing}
            leftSection={<Trash2 size={13} />}
            onClick={() => void clearActivity()}
          >
            Clear activity log
          </Button>
        </div>
      </section>
    </div>
  );
}
