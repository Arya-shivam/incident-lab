# Kubernetes workloads

[Learning index](README.md) · Proposed desktop design

## Meaning

Kubernetes manages declared workloads through API objects and controllers that reconcile desired state with running resources.

## In Incident Lab

Kubernetes exercises expose real Deployments, Services, readiness probes, and cluster credentials scoped to their disposable practice cluster.

## Why it matters

A running container does not prove a Service routes correctly. Operational debugging needs real cluster behavior rather than a static YAML check alone.

## Failure example

Pods are ready but a Service target port is wrong. A pod-status-only check reports success while actual requests fail.

## Check your understanding

Explain the roles of a Deployment, Pod, Service, readiness probe, and in-cluster request in the routing exercise.

## Related decisions

[ADR-006](../desktop/SPEC.md#adr-006), [ADR-010](../desktop/SPEC.md#adr-010).

