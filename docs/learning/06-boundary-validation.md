# Boundary validation

[Learning index](README.md) · Proposed desktop design

## Meaning

Boundary validation checks data when it enters a trusted subsystem from a source that may be malformed or unauthorized.

## In Incident Lab

Go validates desktop arguments, manifest files, Docker responses, provider tool calls, and imported records before using them as domain values.

## Why it matters

Internal code can then work with known shapes instead of repeatedly guessing what a payload contains.

## Failure example

A model requests a read using an absolute kubeconfig path. The tool must reject the request even when its JSON has the expected field names.

## Check your understanding

Name the shape, ownership, path, and size checks needed for a file-read operation.

## Related decisions

[ADR-011](../desktop/SPEC.md#adr-011), [ADR-012](../desktop/SPEC.md#adr-012), [ADR-014](../desktop/SPEC.md#adr-014).

