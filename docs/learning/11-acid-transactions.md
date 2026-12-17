# ACID transactions

[Learning index](README.md) · Proposed desktop design

## Meaning

A transaction groups database changes into a single commit. ACID describes atomicity, consistency, isolation, and durability under the database's configured guarantees.

## In Incident Lab

Submission creation stores the snapshot, queued result, and grading job together. If that transaction fails, none of those records becomes an accepted submission.

## Why it matters

The UI must not show a submission that has no grading job. A transaction handles related database records, not Docker effects.

## Failure example

Committing the result before inserting the job leaves a permanently queued result if the app exits between those writes.

## Check your understanding

Explain why a SQLite transaction cannot roll back a container that Docker already started.

## Related decisions

[ADR-004](../desktop/SPEC.md#adr-004), [ADR-005](../desktop/SPEC.md#adr-005), [ADR-009](../desktop/SPEC.md#adr-009).

