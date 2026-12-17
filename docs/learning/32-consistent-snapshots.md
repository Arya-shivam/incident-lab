# Consistent source snapshots

[Learning index](README.md) · Proposed desktop design

## Meaning

A consistent snapshot captures source at a coordinated point so files cannot represent incompatible moments in an edit.

## In Incident Lab

The proposed capture pauses lab writers and blocks managed saves while a separate read-only helper copies permitted workspace files. Capture cleanup resumes the lab even after failure.

## Why it matters

Flushing editor saves alone is insufficient because a terminal command can also write source. A helper is needed because an in-container bridge cannot execute while its container is paused.

## Failure example

The capture reads a newly renamed interface file but an older caller file, producing a combination the learner never submitted.

## Check your understanding

Explain how the capture coordinates every writer and how startup repairs a crash that left the lab paused.

## Related decisions

[ADR-009](../desktop/SPEC.md#adr-009).

