# Resource limits

[Learning index](README.md) · Proposed desktop design

## Meaning

Resource limits bound CPU, memory, process counts, output, and execution duration for a workload.

## In Incident Lab

The runtime adapter applies limits to practice applications and graders. Kubernetes and compiler workloads need separately verified budgets.

## Why it matters

A learner can accidentally create an infinite loop, spawn many processes, or generate huge logs. A failed exercise must not exhaust the whole machine.

## Failure example

An overly small memory limit kills a correct Go build. The app incorrectly reports a wrong answer instead of an infrastructure limit.

## Check your understanding

Distinguish a configured limit, current usage, peak usage, and total VM capacity.

## Related decisions

[ADR-010](../desktop/SPEC.md#adr-010), [ADR-015](../desktop/SPEC.md#adr-015).

