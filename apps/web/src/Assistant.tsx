import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import type { ChatMessage, Session, ToolActivity } from '@incident-lab/shared';
import { api, errorMessage, streamChat } from './api';
import { Empty, ErrorNotice } from './ui';

export default function Assistant({ attemptId, session, beforeChat, running }: { attemptId: string; session: Session; beforeChat: () => Promise<void>; running: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [partial, setPartial] = useState('');
  const [tools, setTools] = useState<ToolActivity[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const base = `/attempts/${encodeURIComponent(attemptId)}/chat`;
  useEffect(() => {
    const request = new AbortController();
    setLoading(true);
    void api<ChatMessage[]>(base, 'GET', undefined, request.signal).then(setMessages).catch(cause => {
      if (!request.signal.aborted) setError(`Could not load conversation: ${errorMessage(cause)}`);
    }).finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => { request.abort(); controller.current?.abort(); };
  }, [base]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'nearest' }); }, [messages, partial, tools]);
  const send = async () => {
    if (!draft.trim() || streaming) return;
    setError(null); setStreaming(true); setPartial(''); setTools([]);
    const request = new AbortController(); controller.current = request;
    const text = draft.trim();
    try {
      await beforeChat();
      setDraft('');
      setMessages(current => [...current, { id: crypto.randomUUID(), role: 'user', content: text, tools: [], createdAt: new Date().toISOString() }]);
      await streamChat(base, text, event => {
        if (event.type === 'text') setPartial(current => current + event.text);
        else if (event.type === 'tool') setTools(current => [...current, event.tool]);
        else if (event.type === 'done') { setMessages(current => [...current, event.message]); setPartial(''); setTools([]); }
        else if (event.type === 'error') throw new Error(event.error);
      }, request.signal);
    } catch (cause) {
      setError(request.signal.aborted ? 'Response interrupted. The question may already be saved. Reload the conversation before asking again.' : `AI request failed: ${errorMessage(cause)}`);
    } finally { setStreaming(false); controller.current = null; }
  };
  const reload = async () => {
    try { setMessages(await api<ChatMessage[]>(base)); setPartial(''); setTools([]); setError(null); }
    catch (cause) { setError(`Could not reload conversation: ${errorMessage(cause)}`); }
  };
  return <section className="assistant-pane" aria-label="Read-only AI assistant"><div className="pane-heading"><h2>Investigation assistant</h2><span className="read-only">Read only</span></div><div className="assistant-model">{session.aiModel || 'Model not configured'}<button className="text-button" onClick={() => void reload()} disabled={streaming}>Reload</button></div>
    {!session.aiConfigured && <div className="assistant-setup"><strong>Connect your AI provider</strong><p>Add <code>OPENAI_API_KEY</code> to the project-root <code>.env</code>, then restart the API. See <code>.env.example</code>. Optionally set <code>OPENAI_MODEL</code> or <code>OPENAI_BASE_URL</code>.</p><p>No key is sent to this browser. Files remain yours to edit.</p></div>}
    <div className="conversation" aria-live="polite">{loading ? <Empty>Loading conversation…</Empty> : !messages.length && <div className="assistant-empty"><p>Keep your reasoning in the loop.</p><p className="muted">Ask about the symptoms, inspect a file together, or challenge a hypothesis. The assistant can read evidence, but cannot change files or run shell commands.</p></div>}{messages.map(message => <article className={`chat-message ${message.role}`} key={message.id}><h3>{message.role === 'user' ? 'You' : 'Assistant'}</h3>{message.tools.map((tool, index) => <Tool key={index} activity={tool} />)}<div className="message-content">{message.content}</div></article>)}{(streaming || partial || tools.length > 0) && <article className="chat-message assistant"><h3>Assistant{streaming ? ' · investigating' : ' · interrupted'}</h3>{tools.map((tool, index) => <Tool key={index} activity={tool} />)}<div className="message-content">{partial || (streaming ? 'Reading the investigation…' : '')}</div></article>}<div ref={bottom} /></div>
    {error && <ErrorNotice retry={streaming ? undefined : () => void reload()}>{error}</ErrorNotice>}
    <form className="chat-compose" onSubmit={event => { event.preventDefault(); void send(); }}><label htmlFor="assistant-question">Ask about this lab</label><textarea id="assistant-question" rows={3} value={draft} onChange={event => setDraft(event.target.value)} disabled={!session.aiConfigured || !running || streaming} placeholder={!session.aiConfigured ? 'AI credentials are not configured' : !running ? 'Resume the lab to investigate together' : 'What evidence would rule out this hypothesis?'} onKeyDown={event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void send(); } }} /><div className="compose-actions"><span className="muted">Saved files are sent as context.</span>{streaming ? <button type="button" onClick={() => controller.current?.abort()}><Square size={12} /> Stop response</button> : <button type="submit" aria-label="Send question" disabled={!session.aiConfigured || !running || !draft.trim() || loading}><ArrowUp size={16} /> Ask</button>}</div></form>
  </section>;
}
function Tool({ activity }: { activity: ToolActivity }) {
  return <details className="tool-activity"><summary>{activity.name}</summary><pre>{JSON.stringify(activity.input, null, 2)}</pre><pre>{activity.output || 'No output returned.'}</pre></details>;
}
