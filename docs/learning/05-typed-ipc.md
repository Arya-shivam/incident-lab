# Typed inter-process communication

[Learning index](README.md) · Proposed desktop design

## Meaning

IPC moves requests and responses between execution contexts. Typed contracts define the permitted operation and its data shape.

## In Incident Lab

The frontend requests a named operation such as starting an attempt. Generated Wails bindings carry its arguments to Go and return a result or error.

## Why it matters

The UI does not need unrestricted shell or Docker access. Generated types reduce accidental disagreement between frontend and backend.

## Failure example

An exported generic method that accepts any host command defeats the narrow contract, even if its TypeScript signature is accurate.

## Check your understanding

Distinguish type correctness from authorization. A valid attempt identifier can still belong to a different learner.

## Related decisions

[ADR-002](../desktop/SPEC.md#adr-002), [ADR-011](../desktop/SPEC.md#adr-011), [ADR-012](../desktop/SPEC.md#adr-012).

