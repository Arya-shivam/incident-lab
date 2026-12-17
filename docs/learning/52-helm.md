# Helm charts

[Learning index](README.md) · Proposed desktop design

## Meaning

A Helm chart packages Kubernetes templates and values so a release can be rendered and applied reproducibly.

## In Incident Lab

Learners change saved chart files, apply a Helm upgrade to the practice cluster, and submit source that can rebuild recovery independently.

## Why it matters

A live kubectl edit can repair the current cluster without changing the chart. Submission grading must detect that the source still reproduces the bug.

## Failure example

The learner fixes a live Service but leaves its chart targetPort unchanged. A fresh grading cluster still routes traffic to the wrong port.

## Check your understanding

Explain the difference between saved values, rendered manifests, an installed release, and an imperative live edit.

## Related decisions

[ADR-001](../desktop/SPEC.md#adr-001), [ADR-010](../desktop/SPEC.md#adr-010).

