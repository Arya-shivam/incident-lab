# Durable job queues

[Learning index](README.md) · Proposed desktop design

## Meaning

A durable queue records unfinished work on disk so the work can be recovered after the application exits.

## In Incident Lab

A start, reset, or grade action creates a SQLite job. A Go worker claims ready jobs, executes them, records outcomes, and schedules bounded retries.

## Why it matters

A goroutine or channel can coordinate running work but cannot preserve queued work through a crash.

## Failure example

The app accepts a submission and places its grading request only in a channel. A forced exit loses that request although history still says queued.

## Check your understanding

Explain which job fields must survive restart, including owner, operation, payload version, attempt count, and retry time.

## Related decisions

[ADR-005](../desktop/SPEC.md#adr-005).

