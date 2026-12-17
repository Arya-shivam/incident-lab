# Local-first application design

[Learning index](README.md) · Proposed desktop design

## Meaning

Local-first design keeps the application's primary records and useful workflows on the user's computer.

## In Incident Lab

The desktop catalog, notes, attempts, and history are available from local storage. A downloaded lab runs without a cloud backend. Cloud AI and first-time runtime downloads still need network access.

## Why it matters

A learner should not lose access to yesterday's work because the AI provider is unavailable.

## Failure example

Starting the desktop app with the network disconnected must not block the history screen. A missing runtime must explain that its download needs a connection.

## Check your understanding

Explain the difference between an offline catalog, an offline runnable exercise, and an offline AI model.

## Related decisions

[ADR-003](../desktop/SPEC.md#adr-003), [ADR-008](../desktop/SPEC.md#adr-008), [ADR-014](../desktop/SPEC.md#adr-014).

