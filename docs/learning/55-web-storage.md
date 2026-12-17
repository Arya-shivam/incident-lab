# Web storage

[Learning index](README.md) · Windows MVP

## Meaning

Local storage keeps string values for a particular origin in a browser profile. A WebView can use the same API.

## In Incident Lab

The scratchpad writes the complete Go source under one versioned key. An empty string represents a deliberately cleared editor. A missing key loads boilerplate.

## Why it matters

A small draft survives reopening without a server. Each write is synchronous, so large workspaces need another storage strategy.

## Failure example

Two windows load the same draft. The second window saves stale text over the first. Export a copy before switching profiles or clearing data.

## Check your understanding

Why should a restart test reuse the same profile while an independent test run creates a fresh profile?

## Related decisions

[ADR-019](../desktop/SPEC.md#adr-019)
