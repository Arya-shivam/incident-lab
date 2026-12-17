# Domain modeling

[Learning index](README.md) · Proposed desktop design

## Meaning

Domain modeling represents product concepts and their invariants directly in data structures.

## In Incident Lab

An attempt pins a learner, exercise version, language, and lifecycle state. A submission result refers to exactly one frozen snapshot.

## Why it matters

These relationships prevent ambiguous states, such as a passing result with no source capture or an attempt that changes language after its files exist.

## Failure example

Representing every operation as an unstructured map lets a resume job accidentally replace a Go workspace with JavaScript starters.

## Check your understanding

Explain which properties belong to the exercise definition and which belong to a learner's attempt.

## Related decisions

[ADR-001](../desktop/SPEC.md#adr-001), [ADR-009](../desktop/SPEC.md#adr-009), [ADR-012](../desktop/SPEC.md#adr-012).

