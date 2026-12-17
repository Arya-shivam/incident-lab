# Performance measurement

[Learning index](README.md) · Proposed desktop design

## Meaning

A useful performance measurement names the workload, boundary, environment, and resource being measured.

## In Incident Lab

Desktop verification measures cold and warm startup, UI responsiveness, app process memory, Docker VM memory, image disk use, and grading peaks separately.

## Why it matters

A small installer or a faster language does not establish a faster complete lab. Compiler caches and existing VM state can change the result.

## Failure example

A warm cached Go run is compared with an uncached Node setup and reported as a framework speedup. The comparison measured different work.

## Check your understanding

Explain how to compare equivalent builds without counting a configured memory cap as actual RAM usage.

## Related decisions

[ADR-002](../desktop/SPEC.md#adr-002), [ADR-015](../desktop/SPEC.md#adr-015), [ADR-018](../desktop/SPEC.md#adr-018).

