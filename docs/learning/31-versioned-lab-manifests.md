# Versioned lab manifests

[Learning index](README.md) · Proposed desktop design

## Meaning

A manifest declares the content and execution contract of an exercise. Versioning makes changes to that contract identifiable.

## In Incident Lab

Existing lab.json files describe starters, runtimes, services, and grading. The target extends the contract to distinguish machine-coding boilerplate from bug-fix starters.

## Why it matters

Attempts and submissions need to pin the exercise they actually used. A changed grader must not silently reinterpret a historical result.

## Failure example

An author adds a new required HTTP field without increasing the exercise version. A previously valid snapshot now fails under an unexplained contract.

## Check your understanding

Identify the requirement, starter, runtime, and grader versions needed to reproduce a result.

## Related decisions

[ADR-001](../desktop/SPEC.md#adr-001), [ADR-006](../desktop/SPEC.md#adr-006), [ADR-010](../desktop/SPEC.md#adr-010).

