# Leases and concurrency control

[Learning index](README.md) · Proposed desktop design

## Meaning

Concurrency control prevents incompatible operations from manipulating the same state. A lease records temporary ownership that can expire after a worker disappears.

## In Incident Lab

The target uses one application owner per data directory, bounded workers, per-attempt operation locks, and durable job leases. Different attempts need not share a global workspace lock.

## Why it matters

Reset must not replace source during snapshot capture. An expired worker must not commit a stale result after another worker takes ownership.

## Failure example

Worker A pauses, its lease expires, and worker B claims the job. A stale completion from A must be rejected using its claim token.

## Check your understanding

Explain the difference between an in-memory mutex and a durable lease, and why lease expiry alone does not fence stale workers.

## Related decisions

[ADR-005](../desktop/SPEC.md#adr-005), [ADR-009](../desktop/SPEC.md#adr-009), [ADR-015](../desktop/SPEC.md#adr-015).

