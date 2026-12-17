# Idempotency

[Learning index](README.md) · Proposed desktop design

## Meaning

An idempotent operation converges to the same intended state when it is repeated.

## In Incident Lab

A start job derives stable resource names from installation, attempt, and role identifiers. It inspects an existing resource before creating or reusing it.

## Why it matters

A retry after an uncertain Docker response must not start a second workspace. Stable names alone are insufficient unless ownership labels also match.

## Failure example

Docker creates a container but the client times out. Retrying with a random new name creates a duplicate resource.

## Check your understanding

Describe how ensure-running differs from blindly create-and-start, and why an ownership mismatch must fail.

## Related decisions

[ADR-005](../desktop/SPEC.md#adr-005), [ADR-007](../desktop/SPEC.md#adr-007).

