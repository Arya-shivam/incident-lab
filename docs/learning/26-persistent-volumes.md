# Persistent volumes

[Learning index](README.md) · Proposed desktop design

## Meaning

A volume stores data independently of a container's writable layer and process lifetime.

## In Incident Lab

Attempt source and exercise database state live in owned Docker volumes. Stop retains those volumes. Reset intentionally replaces the selected workspace after confirmation.

## Why it matters

A compiler process can exit without deleting the learner's code. Persistent storage also means cleanup must distinguish disposable grading data from retained practice data.

## Failure example

A generic cleanup routine removes every volume bearing the project prefix, including another installation's attempts.

## Check your understanding

Explain which data survives stop, resume, reset, and a grader cleanup operation.

## Related decisions

[ADR-006](../desktop/SPEC.md#adr-006), [ADR-009](../desktop/SPEC.md#adr-009), [ADR-015](../desktop/SPEC.md#adr-015).

