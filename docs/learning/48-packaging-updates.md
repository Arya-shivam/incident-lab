# Desktop packaging and updates

[Learning index](README.md) · Proposed desktop design

## Meaning

Packaging assembles the production application and its assets for installation. Updates replace software while preserving compatible user data.

## In Incident Lab

The release includes the Go host, built UI, catalog, and exercise assets. The installer detects prerequisites. Docker images are separate versioned artifacts.

## Why it matters

A development command can hide dependency and path assumptions that fail after installation on another machine.

## Failure example

The packaged app resolves starters relative to the source checkout. It works for the developer but fails on a clean Windows account.

## Check your understanding

Explain the differences between installer download size, installed app size, runtime image disk use, and working data.

## Related decisions

[ADR-008](../desktop/SPEC.md#adr-008), [ADR-018](../desktop/SPEC.md#adr-018).

