# Relational data modeling

[Learning index](README.md) · Proposed desktop design

## Meaning

Relational modeling stores records in tables connected by keys. Constraints enforce relationships independently of application screens.

## In Incident Lab

Learners own attempts. Attempts have snapshots, messages, and results. Foreign keys reject references to missing owners. Unique constraints enforce the selected active-attempt policy.

## Why it matters

Backend mistakes should not create a result for a nonexistent snapshot or two active attempts for one learner.

## Failure example

A history screen hides a duplicate attempt, but the duplicate still runs containers. A database constraint prevents the invalid record instead of concealing it.

## Check your understanding

Sketch the learner, attempt, snapshot, result, and job relationships, including their one-to-many relationships.

## Related decisions

[ADR-004](../desktop/SPEC.md#adr-004), [ADR-005](../desktop/SPEC.md#adr-005), [ADR-012](../desktop/SPEC.md#adr-012).

