# State machines

[Learning index](README.md) · Proposed desktop design

## Meaning

A state machine defines allowed states, actions, and transitions. It rejects transitions that have no valid meaning.

## In Incident Lab

An attempt moves through provisioning, running, stopping, stopped, or failed. A result moves through queued, running, and a terminal verdict.

## Why it matters

The backend can reject terminal access before provisioning completes and reject a second start while a stop is active.

## Failure example

Two clicks launch start and reset concurrently. Without transition rules, both jobs can manipulate the same workspace.

## Check your understanding

Describe which actions are legal for a stopped attempt and why a grading failure differs from a provisioning failure.

## Related decisions

[ADR-005](../desktop/SPEC.md#adr-005), [ADR-011](../desktop/SPEC.md#adr-011), [ADR-015](../desktop/SPEC.md#adr-015).

