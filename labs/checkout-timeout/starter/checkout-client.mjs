const responseDeadlineMs = 180;

// Used by both Preview and terminal replay. The adapter returns status and body.
export function makeCheckoutSender(base = '') {
  return async ({ checkout, key, requestId }) => {
    const signal = AbortSignal.timeout(responseDeadlineMs);
    try {
      const response = await fetch(`${base}/api/checkout`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': key,
          'x-request-id': requestId
        },
        body: JSON.stringify(checkout),
        signal
      });
      return { status: response.status, body: await response.json() };
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      throw error;
    }
  };
}

export async function submitCheckout({ checkout, key, requestId, send }) {
  for (let attempt = 1; ; attempt++) {
    const attemptId = `${requestId}-a${attempt}`;
    try {
      const { status, body } = await send({ checkout, key, requestId: attemptId });
      return { outcome: status === 200 || status === 201 ? 'success' : 'error', status, body, requestId: attemptId };
    } catch (error) {
      if (error?.name !== 'TimeoutError') return { outcome: 'error', requestId: attemptId };
      if (attempt === 3) return { outcome: 'timeout', requestId: attemptId };
    }
  }
}
