# Reproducible grading

[Learning index](README.md) · Proposed desktop design

## Meaning

Reproducible grading runs a declared source snapshot against a known exercise contract in fresh controlled dependencies.

## In Incident Lab

The grader starts from saved source, pinned exercise assets, and newly provisioned services. Kubernetes uses a separate grading cluster.

## Why it matters

A source fix should work without relying on a database edit or a manual command that exists only in the practice environment.

## Failure example

A learner adds an index manually in the live database. The live replay improves, but snapshot grading fails because source setup never creates the index.

## Check your understanding

Explain what a grade proves, why laptop latency is a poor universal correctness threshold, and what remains outside the grader's assertions.

## Related decisions

[ADR-010](../desktop/SPEC.md#adr-010).

