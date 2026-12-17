# Immutable submissions

[Learning index](README.md) · Proposed desktop design

## Meaning

An immutable record does not change after creation. A content hash identifies the bytes captured, but is not itself a protection against modification.

## In Incident Lab

A submission points to a write-once source snapshot and its content hash. Later saves update the practice workspace and create new submissions only on request.

## Why it matters

A passing historical result must retain the source that produced it. Hashing helps detect mismatches, while storage rules enforce write-once behavior.

## Failure example

A mutable snapshot row is overwritten with the current workspace whenever history opens. The old grade now appears to describe different code.

## Check your understanding

Explain why retry reuses the same snapshot while a new submission creates a new snapshot and result.

## Related decisions

[ADR-009](../desktop/SPEC.md#adr-009), [ADR-010](../desktop/SPEC.md#adr-010).

