# kind clusters

[Learning index](README.md) · Proposed desktop design

## Meaning

kind creates local Kubernetes clusters whose nodes run as Docker containers.

## In Incident Lab

The platform owns separate practice and grading clusters. Stop removes a practice cluster. Resume reconstructs it from saved chart source.

## Why it matters

kind provides a real local Kubernetes API, but node images and privileged node containers add resource cost. This is not the same as one lightweight app container.

## Failure example

A cleanup operation deletes every cluster instead of only the exact owned grading cluster, disrupting practice and unrelated work.

## Check your understanding

Explain why snapshot grading uses a different cluster and why personal kubeconfig must never enter the workspace or AI context.

## Related decisions

[ADR-006](../desktop/SPEC.md#adr-006), [ADR-007](../desktop/SPEC.md#adr-007), [ADR-010](../desktop/SPEC.md#adr-010).

