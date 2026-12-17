# Authorization and ownership

[Learning index](README.md) · Proposed desktop design

## Meaning

Authorization decides whether an authenticated learner may perform a particular action on a particular resource.

## In Incident Lab

Every file, terminal, preview, result, and reset operation checks ownership in Go. Docker resource ownership includes installation and role identifiers as well as attempt identity.

## Why it matters

Hiding another learner's attempt in the UI does not prevent a direct call using that attempt's identifier.

## Failure example

Learner A requests learner B's file through a valid typed binding. The backend verifies only that the identifier exists and returns private work.

## Check your understanding

Explain why a UUID, a hidden button, and an authenticated session are each insufficient proof of resource ownership.

## Related decisions

[ADR-012](../desktop/SPEC.md#adr-012), [ADR-013](../desktop/SPEC.md#adr-013).

