# Transactional outbox

[Learning index](README.md) · Proposed desktop design

## Meaning

A transactional outbox commits the intent to perform an external action with the database state that requires that action.

## In Incident Lab

The existing app uses PostgreSQL outbox records before dispatching to BullMQ. The target SQLite jobs table can itself serve as durable intent; it does not need a second broker-dispatch table.

## Why it matters

The attempt transition and its pending operation cannot become separated by a process exit between database writes.

## Failure example

The database records running before Docker starts, and the process then crashes. The durable job must remain available to complete or reconcile the operation.

## Check your understanding

Explain why durable intent plus reconciliation replaces the need for an impossible single transaction across SQLite and Docker.

## Related decisions

[ADR-005](../desktop/SPEC.md#adr-005).

