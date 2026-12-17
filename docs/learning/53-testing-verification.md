# Verification through complete user workflows

[Learning index](README.md) · Proposed desktop design

## Meaning

Workflow verification checks the behavior a user depends on across component boundaries, not only whether individual modules compile.

## In Incident Lab

Each milestone ends with a visible result. The first Node lab must support saved edits, real terminal input, reload, logs, preview, lifecycle controls, and independent grading before claiming parity.

## Why it matters

A successful Go build says nothing about whether a packaged terminal receives input or whether sign-out revokes previews.

## Failure example

Unit tests mock Docker successfully, but the installed app cannot connect through Windows named pipes. The main exercise workflow is unusable.

## Check your understanding

Design one verification that proves starter failure, manual repair, passing submission, later edit, restart, and historical snapshot preservation.

## Related decisions

[ADR-016](../desktop/SPEC.md#adr-016), [ADR-018](../desktop/SPEC.md#adr-018).

