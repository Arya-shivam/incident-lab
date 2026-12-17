# Component libraries

[Learning index](README.md) · Windows dashboard

## Meaning

A component library supplies reusable controls with common styling, states and behavior. The application still owns the meaning of the data.

## In Incident Lab

Mantine AppShell reserves space for navigation. The sidebar buttons and selector update one React state value so the library shows the same filter whichever control you use.

## Why it matters

A shared theme keeps controls consistent. Bundling the library locally keeps the dashboard usable offline. Check the production bundle because unused styles can still add weight.

## Failure example

An incident has a severity instead of a difficulty. Including incidents in the lab count would make the three sidebar totals disagree with the library. Derive both from the domain collection.

## Check your understanding

Why should a difficulty filter change the exercise list while leaving the overall distribution visible?

## Related decisions

[ADR-020](../desktop/SPEC.md#adr-020)
