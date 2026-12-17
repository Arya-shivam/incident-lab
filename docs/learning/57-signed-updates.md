# Signed software updates

[Learning index](README.md) · Windows desktop

## Meaning

A digital signature confirms that the holder of the private signing key authenticated a message. The corresponding public key verifies it.

## In Incident Lab

GitHub Actions signs a manifest with the build number, platform, file size and SHA-256 digest. The desktop app verifies the manifest and compares the downloaded executable against it before starting the replacement process.

## Why it matters

The verifier can authenticate a public download without keeping a GitHub token or sharing the signing key with installed copies.

## Failure example

An old release still has a valid signature. The updater must also compare build numbers to prevent a downgrade.

## Check your understanding

Why does the app verify both the signature and the executable hash?

## Related decisions

[ADR-021](../desktop/SPEC.md#adr-021)
