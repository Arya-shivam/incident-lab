# Write-ahead logging

[Learning index](README.md) · Proposed desktop design

## Meaning

Write-ahead logging records database changes in a log before those changes are folded into the main database file.

## In Incident Lab

WAL mode is a SQLite configuration candidate for concurrent history reads and short job writes. SQLite still permits only one writer at a time.

## Why it matters

WAL may reduce interference between readers and writers, but it does not replace a bounded writer policy, checkpoints, or verified backup procedures.

## Failure example

Copying only the main database file while committed changes remain in its WAL can produce an incomplete backup.

## Check your understanding

Explain the roles of the main database, WAL, and checkpoint without claiming that WAL enables unlimited concurrent writes.

## Related decisions

[ADR-004](../desktop/SPEC.md#adr-004), [ADR-017](../desktop/SPEC.md#adr-017).

