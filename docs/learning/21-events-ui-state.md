# Events and UI state

[Learning index](README.md) · Proposed desktop design

## Meaning

Events notify the UI that something happened. The UI derives its display from authoritative backend state and ordered updates.

## In Incident Lab

Go emits provisioning progress and result changes. Each event identifies its attempt or session so an old operation cannot update a newly opened workspace.

## Why it matters

Events improve responsiveness, but they are not durable records. Reopening history must read SQLite rather than replay an assumed complete event stream.

## Failure example

A delayed ready event from attempt A changes the UI after the learner opens attempt B. Missing identity checks attach the wrong terminal.

## Check your understanding

Explain how the UI recovers if it misses an event while the window reloads.

## Related decisions

[ADR-011](../desktop/SPEC.md#adr-011).

