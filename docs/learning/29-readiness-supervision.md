# Readiness and supervision

[Learning index](README.md) · Proposed desktop design

## Meaning

Supervision manages process lifetime. Readiness checks whether a running service is actually able to serve its intended work.

## In Incident Lab

The supervisor restarts exercise applications after saved changes. Provisioning waits for dependencies to become ready before declaring an attempt running.

## Why it matters

A live process is not sufficient evidence of a usable application. Go reloads must replace the whole process group rather than leave old compiled servers behind.

## Failure example

The old server keeps the port after a reload and the preview shows stale behavior even though the editor saved the fix.

## Check your understanding

Explain the difference between process started, service healthy, readiness passed, and behavioral correctness.

## Related decisions

[ADR-006](../desktop/SPEC.md#adr-006), [ADR-015](../desktop/SPEC.md#adr-015).

