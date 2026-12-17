# Separation of concerns

[Learning index](README.md) · Proposed desktop design

## Meaning

Separation of concerns assigns each responsibility a clear owner and keeps unrelated details out of its interface.

## In Incident Lab

The workspace module decides whether an attempt can start. The Docker adapter knows how to create its container. The UI displays progress.

## Why it matters

A Docker SDK change should not require rewriting the catalog screen. Narrow interfaces also make it possible to test behavior with the real dependency at the relevant boundary.

## Failure example

A database row containing a Docker SDK object couples persistence to the runtime client and complicates upgrades.

## Check your understanding

Trace a start request without allowing UI code to decide container names or authorize another learner's attempt.

## Related decisions

[ADR-003](../desktop/SPEC.md#adr-003), [ADR-011](../desktop/SPEC.md#adr-011).

