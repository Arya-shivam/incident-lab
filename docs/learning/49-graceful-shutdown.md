# Graceful shutdown

[Learning index](README.md) · Proposed desktop design

## Meaning

Graceful shutdown stops accepting new work, settles active operations within bounds, and releases resources without losing durable intent.

## In Incident Lab

The app saves editor changes, closes streams, handles worker leases, and follows the user's selected keep-running or save-and-stop policy. It never shuts down unrelated Docker projects.

## Why it matters

Window closure and backend exit are different events. A background job must not disappear because the window is hidden.

## Failure example

The app exits while capture has paused the practice container. A missing recovery rule leaves the learner's workspace frozen after restart.

## Check your understanding

Explain which work must finish before exit, which work can resume later, and which cleanup needs its own timeout.

## Related decisions

[ADR-005](../desktop/SPEC.md#adr-005), [ADR-009](../desktop/SPEC.md#adr-009), [ADR-015](../desktop/SPEC.md#adr-015).

