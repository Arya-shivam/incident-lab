import type { ChatEvent } from '@incident-lab/shared';

let sessionUnauthorized: (() => void) | undefined;
export function onSessionUnauthorized(listener: () => void) {
  sessionUnauthorized = listener;
  return () => { if (sessionUnauthorized === listener) sessionUnauthorized = undefined; };
}
export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
export function errorMessage(error: unknown) { return error instanceof Error ? error.message : String(error); }

async function ensureOk(response: Response) {
  if (response.ok) return;
  const text = await response.text();
  let detail = text;
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && 'error' in parsed && typeof parsed.error === 'string') detail = parsed.error;
  } catch { /* Non-JSON upstream errors retain their original body. */ }
  throw new ApiError(detail || `${response.status} ${response.statusText}`, response.status);
}

async function request(path: string, init: RequestInit) {
  const listener = sessionUnauthorized;
  const response = await fetch(`/api${path}`, init);
  // A failed login is form feedback, and an old account's requests cannot clear a new session.
  if (response.status === 401 && path !== '/login' && listener && listener === sessionUnauthorized && !init.signal?.aborted) {
    sessionUnauthorized = undefined;
    listener();
  }
  await ensureOk(response);
  return response;
}

export async function api<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await request(path, {
    method, signal,
    ...(body !== undefined ? { headers: { 'Content-Type': 'application/json' } } : {}),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return response.json() as Promise<T>;
}

// Decode complete SSE records, not network chunks: a UTF-8 character or JSON event can span reads.
export async function streamChat(path: string, message: string, onEvent: (event: ChatEvent) => void, signal: AbortSignal) {
  const response = await request(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }), signal,
  });
  if (!response.body) throw new Error('The API returned no chat stream.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let complete = false;
  function consume(record: string) {
    const data = record.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
    if (!data) return;
    const event = JSON.parse(data) as ChatEvent;
    if (event.type === 'done' || event.type === 'error') complete = true;
    onEvent(event);
  }
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      buffer = buffer.replace(/\r\n/g, '\n');
      let separator: number;
      while ((separator = buffer.indexOf('\n\n')) !== -1) {
        consume(buffer.slice(0, separator));
        buffer = buffer.slice(separator + 2);
      }
      if (done) break;
    }
    if (buffer.trim()) consume(buffer);
    if (!complete) throw new Error('The AI stream ended before a final response. Your question may have been saved; reload the conversation before retrying.');
  } finally { reader.releaseLock(); }
}
