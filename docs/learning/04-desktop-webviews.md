# Desktop webviews

[Learning index](README.md) · Proposed desktop design

## Meaning

A webview renders HTML, CSS, and JavaScript inside a desktop window. Its presence does not make the interface a native widget implementation.

## In Incident Lab

Wails hosts the existing React interface through Windows WebView2. The Go host and the webview communicate through the desktop bridge.

## Why it matters

This preserves Monaco and xterm. It also means browser processes and rendering costs remain even after the platform backend moves from Node to Go.

## Failure example

Loading an exercise's HTML into the privileged desktop webview could expose application bindings to that exercise.

## Check your understanding

Explain why a small executable does not establish low total process memory.

## Related decisions

[ADR-002](../desktop/SPEC.md#adr-002), [ADR-013](../desktop/SPEC.md#adr-013).

