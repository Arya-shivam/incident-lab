# Streams and backpressure

[Learning index](README.md) · Proposed desktop design

## Meaning

A stream delivers data over time. Backpressure limits production or delivery when a consumer cannot keep up.

## In Incident Lab

Terminal output, logs, and download progress use bounded buffers. The backend batches or pauses delivery and clearly distinguishes intentional truncation from complete output.

## Why it matters

An exercise can print indefinitely. Keeping every byte in Go memory or React state would eventually make the app unusable.

## Failure example

A command prints faster than xterm renders. An unbounded event queue grows even though the visible terminal appears responsive at first.

## Check your understanding

Explain which output must remain ordered and which progress updates can safely be coalesced.

## Related decisions

[ADR-011](../desktop/SPEC.md#adr-011), [ADR-015](../desktop/SPEC.md#adr-015).

