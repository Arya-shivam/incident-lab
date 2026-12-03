import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { ErrorNotice } from './ui';

export default function LabTerminal({ attemptId, running, kubernetes, terminalOnly }: { attemptId: string; running: boolean; kubernetes: boolean; terminalOnly: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const [connection, setConnection] = useState('Disconnected');
  const [error, setError] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    if (!running || !container.current) return;
    let disposed = false;
    const terminal = new Terminal({ cursorBlink: true, fontSize: 13, fontFamily: 'Consolas, monospace', theme: { background: '#131217', foreground: '#e5e5e7', cursor: '#ffffff', selectionBackground: '#34343b' }, scrollback: 5000 });
    const fit = new FitAddon(); terminal.loadAddon(fit); terminal.open(container.current); fit.fit();
    setConnection('Connecting'); setError(null);
    const url = new URL(`/api/attempts/${encodeURIComponent(attemptId)}/terminal`, window.location.href);
    url.protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url); socket.binaryType = 'arraybuffer';
    const resize = () => {
      if (disposed || !container.current || container.current.clientWidth === 0 || container.current.clientHeight === 0) return;
      fit.fit();
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'resize', cols: terminal.cols, rows: terminal.rows }));
    };
    socket.onopen = () => { if (!disposed) { setConnection('Connected'); resize(); terminal.focus(); } };
    socket.onmessage = event => {
      if (disposed) return;
      if (event.data instanceof ArrayBuffer) terminal.write(new Uint8Array(event.data));
      else if (typeof event.data === 'string') terminal.write(event.data);
    };
    socket.onerror = () => { if (!disposed) setError('Terminal connection failed. Check that the local API and lab container are running. Reconnect starts a new shell.'); };
    socket.onclose = event => {
      if (!disposed) { setConnection('Disconnected'); setError(`Terminal disconnected${event.reason ? `: ${event.reason}` : ` (code ${event.code})`}. Reconnect opens a new shell; application processes remain in the running container.`); }
    };
    const input = terminal.onData(data => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'input', data })); });
    const observer = new ResizeObserver(resize); observer.observe(container.current);
    return () => { disposed = true; observer.disconnect(); input.dispose(); socket.close(1000, 'Leaving terminal'); terminal.dispose(); };
  }, [attemptId, running, generation]);
  return <div className="terminal-panel"><div className="terminal-status"><span>{running ? connection : 'Workspace shell unavailable'}</span>{running && connection === 'Disconnected' && <button onClick={() => setGeneration(value => value + 1)}>Reconnect · new shell</button>}<span className="terminal-mode">{kubernetes ? 'Workspace shell · live cluster access' : terminalOnly ? 'Terminal-only lesson · no browser preview' : 'Service workspace shell'}</span></div>{error && running && <ErrorNotice>{error}</ErrorNotice>}<div className="terminal-host" ref={container} />{!running && <p className="terminal-unavailable">The shell is available when this workspace is running. Saved files and evidence are preserved.</p>}</div>;
}
