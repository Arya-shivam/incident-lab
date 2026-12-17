# Least privilege

[Learning index](README.md) · Proposed desktop design

## Meaning

Least privilege gives each actor only the capabilities needed for its task.

## In Incident Lab

The UI receives narrow desktop operations. The AI receives read tools. Learner containers receive a workspace but no Docker socket. Only the infrastructure controller gets the control it needs.

## Why it matters

An exercise defect should not automatically grant platform management abilities. Local administrator access remains outside this application's account boundary.

## Failure example

Mounting the host Docker socket into a learner terminal allows that terminal to create new containers with much broader host access.

## Check your understanding

List the privileges required by the desktop host, learner shell, grader, preview page, and Kubernetes controller.

## Related decisions

[ADR-006](../desktop/SPEC.md#adr-006), [ADR-013](../desktop/SPEC.md#adr-013), [ADR-014](../desktop/SPEC.md#adr-014).

