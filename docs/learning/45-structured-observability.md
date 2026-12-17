# Structured observability

[Learning index](README.md) · Proposed desktop design

## Meaning

Observability uses recorded evidence to understand what a system is doing and why an operation failed.

## In Incident Lab

Backend logs identify installation, attempt, job, result, operation, duration, and error category. User-facing progress summarizes that evidence without exposing secrets.

## Why it matters

A grading timeout, an application assertion failure, and a Docker connection failure require different recovery actions.

## Failure example

A single message saying failed has no job identifier or error category. Support cannot tell whether retry is safe or whether the learner's code ran.

## Check your understanding

Explain how to trace one submission from acceptance through provisioning, execution, verdict, and cleanup.

## Related decisions

[ADR-005](../desktop/SPEC.md#adr-005), [ADR-010](../desktop/SPEC.md#adr-010), [ADR-018](../desktop/SPEC.md#adr-018).

