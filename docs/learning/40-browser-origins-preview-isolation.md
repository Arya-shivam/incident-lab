# Browser origins and preview isolation

[Learning index](README.md) · Proposed desktop design

## Meaning

A browser origin separates web content by scheme, host, and port. Privileged desktop bindings require an additional explicit trust boundary.

## In Incident Lab

The proposed gateway gives attempts scoped preview access on loopback origins. Exercise pages open in the browser and never receive the desktop bridge.

## Why it matters

An intentionally broken frontend may execute arbitrary exercise JavaScript. That JavaScript must not control Docker, read platform history, or impersonate another attempt.

## Failure example

The app opens a preview in its main Wails webview. The exercise discovers the bridge and calls a privileged backend operation.

## Check your understanding

Explain why loopback routing, session checks, ticket revocation, and absence of desktop bindings solve different problems.

## Related decisions

[ADR-011](../desktop/SPEC.md#adr-011), [ADR-013](../desktop/SPEC.md#adr-013).

