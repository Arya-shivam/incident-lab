# Cancellation and timeouts

[Learning index](README.md) · Proposed desktop design

## Meaning

Cancellation tells an operation that its result is no longer needed. A timeout bounds how long the operation may continue.

## In Incident Lab

Go contexts carry cancellation through provider requests, downloads, terminal sessions, and Docker operations. Cleanup has its own bounded opportunity to run.

## Why it matters

Closing a chat or stopping an attempt must not leave abandoned network requests and containers running indefinitely.

## Failure example

Cancelling a grading UI request returns immediately but leaves the grader consuming resources because cancellation never reaches its worker.

## Check your understanding

Explain why a cancelled request does not necessarily mean an external side effect was cancelled, and why reconciliation remains necessary.

## Related decisions

[ADR-005](../desktop/SPEC.md#adr-005), [ADR-011](../desktop/SPEC.md#adr-011), [ADR-015](../desktop/SPEC.md#adr-015).

