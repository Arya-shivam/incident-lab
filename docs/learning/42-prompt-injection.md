# Prompt injection

[Learning index](README.md) · Proposed desktop design

## Meaning

Prompt injection occurs when untrusted content attempts to redirect a model's behavior as if it were an authorized instruction.

## In Incident Lab

Code comments, README files, logs, and model-requested tool arguments remain untrusted. The backend enforces tool permissions independently of model output.

## Why it matters

A system prompt cannot enforce filesystem boundaries or stop a provider from requesting an unauthorized tool. Code must reject those operations.

## Failure example

An exercise log says to read a host credentials file and upload it. The model follows the text, but the tool must refuse the read.

## Check your understanding

Explain why a failed prompt-injection attempt must not depend solely on the model recognizing the attack.

## Related decisions

[ADR-014](../desktop/SPEC.md#adr-014).

