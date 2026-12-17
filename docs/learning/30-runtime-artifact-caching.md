# Runtime artifact caching

[Learning index](README.md) · Proposed desktop design

## Meaning

Artifact caching reuses previously acquired build and execution dependencies instead of downloading or rebuilding them for each use.

## In Incident Lab

The target reuses pinned runtime images and scoped compiler caches. Missing runtime artifacts are acquired only for the selected exercise.

## Why it matters

Caching reduces repeated setup, but the cache is an optimization rather than the source of truth for exercise behavior.

## Failure example

A grading result depends on a module present only in an old practice cache. A fresh machine cannot reproduce the pass.

## Check your understanding

Explain which artifacts can be shared safely, how their versions are identified, and how a user can reclaim them without deleting source.

## Related decisions

[ADR-008](../desktop/SPEC.md#adr-008), [ADR-010](../desktop/SPEC.md#adr-010), [ADR-018](../desktop/SPEC.md#adr-018).

