# Backups and legacy import

[Learning index](README.md) · Proposed desktop design

## Meaning

A backup preserves a recoverable state. An import translates records from another format or system without silently replacing the original.

## In Incident Lab

The migration preserves IDs, versions, ownership, and history from PostgreSQL where supported. Docker workspace volumes require separate discovery and access checks.

## Why it matters

Copying database records does not move their external workspaces. A valid import must report records whose volumes are unavailable on the selected Docker backend.

## Failure example

An import preserves passing results but drops their source snapshots, leaving history unable to show what was graded.

## Check your understanding

Describe a restore check that compares record relationships and snapshot bytes, and prove a repeated import does not create duplicates.

## Related decisions

[ADR-007](../desktop/SPEC.md#adr-007), [ADR-017](../desktop/SPEC.md#adr-017).

