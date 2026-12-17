# Pseudo-terminals

[Learning index](README.md) · Proposed desktop design

## Meaning

A pseudo-terminal gives a process terminal behavior, including interactive input, screen dimensions, and control sequences.

## In Incident Lab

xterm renders a Docker exec shell. Go forwards input, output, resize messages, and disconnects. The shell runs as the runtime's unprivileged user.

## Why it matters

An interactive shell needs more than a one-time command response. Programs use terminal dimensions and signals to behave correctly.

## Failure example

Input typed before the shell is ready is replayed into a later session after disconnect. Commands execute in the wrong context.

## Check your understanding

Trace shell readiness, bounded startup input, resize, disconnect, and reconnection. Reconnection creates a new shell rather than restoring the previous session.

## Related decisions

[ADR-006](../desktop/SPEC.md#adr-006), [ADR-011](../desktop/SPEC.md#adr-011).

