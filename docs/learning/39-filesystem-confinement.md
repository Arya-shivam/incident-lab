# Filesystem confinement

[Learning index](README.md) · Proposed desktop design

## Meaning

Filesystem confinement restricts file operations to a defined directory and rejects ways to escape it.

## In Incident Lab

Workspace tools accept relative editable paths, reject traversal and protected dependencies, and check symlinks before reads, writes, searches, and snapshots.

## Why it matters

A string that appears to start inside the workspace can still resolve outside it through a symlink. Validation must cover the actual filesystem operation.

## Failure example

A learner creates a workspace symlink to mounted kubeconfig. AI read access must reject the resolved target rather than disclose cluster credentials.

## Check your understanding

Explain why checking for two dots in a path alone does not establish confinement, including archive extraction and symlink races.

## Related decisions

[ADR-009](../desktop/SPEC.md#adr-009), [ADR-014](../desktop/SPEC.md#adr-014).

