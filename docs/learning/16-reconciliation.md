# Reconciliation

[Learning index](README.md) · Proposed desktop design

## Meaning

Reconciliation compares recorded intent with actual external state and repairs differences according to explicit rules.

## In Incident Lab

At startup, Go examines jobs, attempts, paused captures, and exactly owned Docker resources. It can resume valid work, repair an interrupted capture, or report unavailable infrastructure.

## Why it matters

SQLite and Docker cannot commit changes together. Recovery must expect that either system can be ahead of the other.

## Failure example

An attempt is marked running but its container disappeared. Returning the database row without inspecting Docker produces a broken terminal and misleading UI.

## Check your understanding

Explain what recovery should do when a recorded resource is missing, present, paused, or owned by a different installation.

## Related decisions

[ADR-005](../desktop/SPEC.md#adr-005), [ADR-009](../desktop/SPEC.md#adr-009), [ADR-015](../desktop/SPEC.md#adr-015).

