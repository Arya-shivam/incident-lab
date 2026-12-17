# Virtual machines and VMMs

[Learning index](README.md) · Proposed desktop design

## Meaning

A virtual machine runs a guest operating system. A virtual machine monitor manages that VM's execution and resources.

## In Incident Lab

Docker Desktop runs Linux containers inside a managed Linux VM on Windows. WSL2 and Docker VMM are backend choices below the Docker Engine API.

## Why it matters

Changing that backend does not remove Linux images, compilers, or databases. The app should not require a full VM per exercise.

## Failure example

Switching Docker backends makes existing attempt volumes unavailable to the selected engine. Treating those volumes as deleted can lead to destructive recovery.

## Check your understanding

Explain the boundaries between the desktop app, Docker Engine, containers, and the shared Linux VM.

## Related decisions

[ADR-006](../desktop/SPEC.md#adr-006), [ADR-007](../desktop/SPEC.md#adr-007).

