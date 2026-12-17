# Retries with backoff

[Learning index](README.md) · Proposed desktop design

## Meaning

A retry repeats an operation after a failure. Backoff increases the delay between repeated attempts so a dependency has time to recover.

## In Incident Lab

The job worker retries transient runtime failures within an attempt and time budget. Validation errors and wrong-owner requests are not transient failures.

## Why it matters

Immediate unlimited retries can consume CPU, flood logs, and repeatedly mutate infrastructure without improving the chance of success.

## Failure example

A permanently invalid manifest is retried every second forever. The result never becomes actionable and the learner cannot understand the failure.

## Check your understanding

Classify network timeout, invalid path, failed behavioral assertion, and missing Docker into retryable or non-retryable outcomes.

## Related decisions

[ADR-005](../desktop/SPEC.md#adr-005), [ADR-010](../desktop/SPEC.md#adr-010).

