# Modular monolith

[Learning index](README.md) · Proposed desktop design

## Meaning

A modular monolith contains multiple responsibilities in one deployed backend, with explicit boundaries between them.

## In Incident Lab

The Go host contains catalog, workspace, jobs, grading, accounts, preview, and hint modules. SQLite and Docker access sit behind adapters.

## Why it matters

One local application can have clear ownership without running a service for every module. Shared deployment does not require shared mutable state everywhere.

## Failure example

If the React click handler creates Docker containers directly, the application has lost its backend ownership boundary even though it still has one executable.

## Check your understanding

Identify which module owns a submission result and which module performs Docker calls.

## Related decisions

[ADR-003](../desktop/SPEC.md#adr-003).

