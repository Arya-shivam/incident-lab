import {useEffect, useRef, useState} from 'react';
import {Button} from '@mantine/core';
import {Send, Settings, Sparkles, Trash2} from 'lucide-react';
import {AskWithContext} from '../bindings/incidentlab/desktop/internal/ai/service';
import type {Config} from '../bindings/incidentlab/desktop/internal/ai/models';
import {ClearMessages, ListMessages} from '../bindings/incidentlab/desktop/internal/store/service';
import type {ChatMessage} from '../bindings/incidentlab/desktop/internal/store/models';

const providerLabels: Record<string, string> = {
  'claude-cli': 'Claude Code CLI',
  'codex-cli': 'Codex CLI',
  'gemini-cli': 'Gemini CLI',
  'api-key': 'API Key',
  none: 'Not connected',
};

const starterPrompts = [
  'Explain this problem in simple terms',
  'Review my current code and point out any bug',
  'Why did my latest test fail? Give a small hint',
];

export default function CoachPanel({
  exerciseId,
  language = '',
  codeContext = '',
  testOutput = '',
  aiConfig,
  onOpenSettings,
  onActivity,
  embedded = false,
}: {
  exerciseId: string;
  language?: string;
  codeContext?: string;
  testOutput?: string;
  aiConfig: Config | null;
  onOpenSettings: () => void;
  onActivity: () => void;
  embedded?: boolean;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const connected = Boolean(aiConfig && aiConfig.provider !== 'none');
  const providerLabel = providerLabels[aiConfig?.provider ?? 'none'] ?? 'Not connected';

  useEffect(() => {
    let active = true;
    setError('');
    void ListMessages(exerciseId)
      .then(items => {
        if (active) setMessages(items ?? []);
      })
      .catch(() => {
        if (active) setMessages([]);
      });
    return () => {
      active = false;
    };
  }, [exerciseId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({block: 'nearest'});
  }, [messages, busy]);

  async function submit(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await AskWithContext(exerciseId, language, codeContext, testOutput, trimmed);
      setMessages(prev => [...prev, result.userMessage, result.assistantMessage]);
      setQuestion('');
      onActivity();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'AI request failed.');
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    setError('');
    try {
      await ClearMessages(exerciseId);
      setMessages([]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not clear messages.');
    }
  }

  return (
    <aside className={`coach-panel${embedded ? ' coach-panel-embedded' : ''}`} aria-label="AI debugging coach">
      <div className="coach-header">
        <div className="coach-title">
          <Sparkles size={15} />
          <strong>AI Coach</strong>
          <span className={`pill ${connected ? 'pill-ok' : 'pill-muted'}`}>{providerLabel}</span>
        </div>
        <div className="coach-header-actions">
          {messages.length > 0 && (
            <button type="button" className="icon-link" onClick={() => void clear()} title="Clear conversation">
              <Trash2 size={14} />
            </button>
          )}
          <button type="button" className="icon-link" onClick={onOpenSettings} title="AI provider settings">
            <Settings size={14} />
          </button>
        </div>
      </div>

      {!connected ? (
        <div className="coach-setup">
          <p>Connect your Claude, Codex, or Gemini CLI subscription in Settings to get code-aware hints without an API key.</p>
          <Button size="xs" variant="light" onClick={onOpenSettings}>
            Connect CLI in Settings
          </Button>
        </div>
      ) : (
        <>
          <div className="coach-messages" aria-live="polite">
            {messages.length === 0 ? (
              <div className="coach-empty">
                <p>The coach can see your current code{testOutput ? ' and latest test output' : ''}. Chat history saves locally in SQLite.</p>
                <div className="coach-chips">
                  {starterPrompts.map(prompt => (
                    <button
                      key={prompt}
                      type="button"
                      className="coach-chip"
                      disabled={busy}
                      onClick={() => void submit(prompt)}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map(msg => (
                <div key={msg.id} className={`coach-msg coach-msg-${msg.role}`}>
                  <span className="coach-role">{msg.role === 'user' ? 'You' : 'Coach'}</span>
                  <div className="coach-body">{msg.content}</div>
                </div>
              ))
            )}
            {busy && (
              <div className="coach-msg coach-msg-assistant">
                <span className="coach-role">Coach</span>
                <div className="coach-body coach-thinking">Thinking via {providerLabel}…</div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {error && <p className="inline-error" role="alert">{error}</p>}

          <form
            className="coach-compose"
            onSubmit={event => {
              event.preventDefault();
              void submit(question);
            }}
          >
            <textarea
              rows={2}
              value={question}
              disabled={busy}
              placeholder="Ask about your code or failing test… (Ctrl+Enter)"
              onChange={event => setQuestion(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  void submit(question);
                }
              }}
            />
            <Button type="submit" size="xs" loading={busy} disabled={!question.trim()} leftSection={<Send size={13} />}>
              Ask
            </Button>
          </form>
        </>
      )}
    </aside>
  );
}
