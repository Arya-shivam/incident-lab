# Container images

[Learning index](README.md) · Proposed desktop design

## Meaning

An image is a reusable filesystem and startup definition. A container is a running or stopped instance created from an image.

## In Incident Lab

The base runtime contains Node and shared tooling. Go and Python runtimes extend the execution environment. Each attempt receives its own source and writable resources.

## Why it matters

Images reduce repeated setup and keep language tools outside the Windows host. Multiple images may share layers, so their displayed sizes cannot simply be added.

## Failure example

Using a mutable latest tag changes the compiler between two grading runs and undermines reproducibility.

## Check your understanding

Explain what belongs in a runtime image, a learner workspace, and a disposable container layer.

## Related decisions

[ADR-006](../desktop/SPEC.md#adr-006), [ADR-008](../desktop/SPEC.md#adr-008), [ADR-010](../desktop/SPEC.md#adr-010).

