# Schema migrations

[Learning index](README.md) · Proposed desktop design

## Meaning

A schema migration changes the database structure through a versioned, ordered transformation.

## In Incident Lab

The Go application records applied SQLite schema versions. Upgrades check compatibility and use verified backups before changes that cannot be safely reversed.

## Why it matters

Adding a field in application code is insufficient if an installed user's database still has the older layout.

## Failure example

An updated app assumes snapshots have a content-hash column, but startup never migrates existing databases. New installations work while upgrades fail.

## Check your understanding

Explain how a failed migration differs from a failed import and how the application avoids opening a partially upgraded schema.

## Related decisions

[ADR-004](../desktop/SPEC.md#adr-004), [ADR-017](../desktop/SPEC.md#adr-017).

