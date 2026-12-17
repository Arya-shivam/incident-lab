# Go concurrency

[Learning index](README.md) · Proposed desktop design

## Meaning

Goroutines let Go manage multiple activities concurrently. Channels, mutexes, and contexts coordinate work; they do not make shared state automatically safe.

## In Incident Lab

The desktop host handles UI calls, terminal streams, Docker progress, and a bounded job worker without blocking the UI thread.

## Why it matters

One slow image download should not freeze history navigation. Bounded concurrency also prevents many compilers from exhausting host resources.

## Failure example

Launching one unbounded goroutine per terminal chunk can increase memory and reorder work. A channel without a consumer can block shutdown.

## Check your understanding

Identify which operations can overlap across attempts and which operations must serialize within one attempt.

## Related decisions

[ADR-003](../desktop/SPEC.md#adr-003), [ADR-005](../desktop/SPEC.md#adr-005), [ADR-011](../desktop/SPEC.md#adr-011).

