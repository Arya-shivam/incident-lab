# Authentication

[Learning index](README.md) · Proposed desktop design

## Meaning

Authentication establishes which learner is making a request. It does not establish which records that learner may access.

## In Incident Lab

The desktop edition preserves local learner accounts. The Go session model replaces the current browser-cookie mechanism without trusting identity supplied by a UI field.

## Why it matters

Account migration must preserve compatible password verification or use an explicit reset flow. Provider API keys are a separate kind of credential.

## Failure example

A desktop binding accepts an arbitrary email and treats it as a signed-in identity without checking a session.

## Check your understanding

Explain how login, session expiry, and sign-out affect existing terminal and preview access.

## Related decisions

[ADR-012](../desktop/SPEC.md#adr-012), [ADR-017](../desktop/SPEC.md#adr-017).

