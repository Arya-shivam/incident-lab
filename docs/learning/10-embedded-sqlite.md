# Embedded SQLite

[Learning index](README.md) · Proposed desktop design

## Meaning

An embedded database runs as a library in the application rather than as a separate database server.

## In Incident Lab

The Go host opens a database in the OS application-data directory. SQLite stores learning records and durable jobs. Exercise databases still run separately when a lab requires them.

## Why it matters

Removing the platform database service simplifies installation. It does not remove a PostgreSQL exercise or the need for safe transactions.

## Failure example

Putting the live database in the OneDrive source checkout mixes application data with synchronization and development files.

## Check your understanding

Explain why replacing platform PostgreSQL does not change the PostgreSQL transaction exercise.

## Related decisions

[ADR-004](../desktop/SPEC.md#adr-004), [ADR-006](../desktop/SPEC.md#adr-006).

