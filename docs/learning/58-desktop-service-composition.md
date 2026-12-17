# Desktop launcher and service composition

[Learning index](README.md) · Windows workbench

## Meaning

A desktop application can render a local web application in a WebView while starting its supporting services separately.

## In Incident Lab

The launcher starts the Compose platform and waits for the loopback API. A second WebView renders the existing workbench, including the signed-in terminal and grading interface.

## Why it matters

The desktop window can reuse the same application and data as the browser. Docker provides separate lifecycle controls for the services and exercise environments.

## Failure example

A Compose database can work inside its Docker network while startup fails because another project already publishes the same host port. Desktop mode removes the database and Redis host bindings.

## Check your understanding

Why does the workbench window need the loopback API but never need the launcher's update bindings?

## Related decisions

[ADR-022](../desktop/SPEC.md#adr-022)
