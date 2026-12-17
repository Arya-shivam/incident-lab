# Secrets management

[Learning index](README.md) · Proposed desktop design

## Meaning

Secrets management stores credentials separately from ordinary application content and limits where plaintext credentials appear.

## In Incident Lab

The desktop backend reads provider keys from the OS credential store when making AI requests. Keys do not enter renderer state, source snapshots, lab containers, or logs.

## Why it matters

A local database backup or shared exercise should not accidentally include a provider key. OS storage still depends on the host user's security.

## Failure example

A provider error log prints the complete authorization header. The key escapes its intended storage boundary despite correct keychain use.

## Check your understanding

Trace the key from entry to provider request, including redaction, removal, and sign-out behavior for a shared machine.

## Related decisions

[ADR-014](../desktop/SPEC.md#adr-014), [ADR-018](../desktop/SPEC.md#adr-018).

