# Container networking

[Learning index](README.md) · Proposed desktop design

## Meaning

Container networking connects processes through scoped networks, addresses, and service names.

## In Incident Lab

An attempt can have an application and a PostgreSQL service on its own Docker network. The application resolves the configured database name inside that network.

## Why it matters

Per-attempt networks reduce accidental cross-talk and avoid publishing every database port to Windows. The preview gateway provides a controlled access path.

## Failure example

Two attempts share an unqualified database service and one learner's reset clears the other's records.

## Check your understanding

Explain why container localhost differs from Windows localhost and why a database need not publish a host port.

## Related decisions

[ADR-006](../desktop/SPEC.md#adr-006), [ADR-013](../desktop/SPEC.md#adr-013).

