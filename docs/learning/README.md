# Learning index

These files explain the concepts used in the proposed desktop architecture. They describe the target design, not a completed Go implementation. Read the [desktop specification](../desktop/SPEC.md) for the decisions, reasons, and implementation milestones.

Each concept has its own file with a definition, its role in Incident Lab, a reason, a failure example, and a self-check. The numbered order is a suggested reading sequence, not a prerequisite for using the app.

## Read alongside implementation

- Before M1, read desktop webviews, typed IPC, boundary validation, events, and packaging.
- Before M2, read domain modeling, relational data, SQLite, transactions, durable jobs, ownership, migrations, and backups.
- Before M3 and M4, read terminal streams, containers, volumes, snapshots, and grading.
- Before M5 and M6, read exercise contracts, design rubrics, hints, prompt injection, and data minimization.
- Before M7 through M9, read runtime caching, Kubernetes, kind, Helm, recovery, verification, and performance measurement.

## Start with the application shape

1. [Local-first application design](01-local-first.md)
2. [Modular monolith](02-modular-monolith.md)
3. [Separation of concerns](03-separation-of-concerns.md)
4. [Desktop webviews](04-desktop-webviews.md)
5. [Typed inter-process communication](05-typed-ipc.md)
6. [Boundary validation](06-boundary-validation.md)
7. [Domain modeling](07-domain-modeling.md)
8. [State machines](08-state-machines.md)

## Understand persistence and background work

9. [Relational data modeling](09-relational-data-modeling.md)
10. [Embedded SQLite](10-embedded-sqlite.md)
11. [ACID transactions](11-acid-transactions.md)
12. [Write-ahead logging](12-write-ahead-logging.md)
13. [Durable job queues](13-durable-job-queues.md)
14. [Transactional outbox](14-transactional-outbox.md)
15. [Idempotency](15-idempotency.md)
16. [Reconciliation](16-reconciliation.md)
17. [Retries with backoff](17-retries-backoff.md)
18. [Leases and concurrency control](18-leases-concurrency-control.md)

## Follow requests and running programs

19. [Go concurrency](19-go-concurrency.md)
20. [Cancellation and timeouts](20-cancellation-timeouts.md)
21. [Events and UI state](21-events-ui-state.md)
22. [Streams and backpressure](22-streams-backpressure.md)
23. [Pseudo-terminals](23-terminal-pty.md)
24. [Container images](24-container-images.md)
25. [Virtual machines and VMMs](25-virtual-machines-vmm.md)
26. [Persistent volumes](26-persistent-volumes.md)
27. [Container networking](27-container-networking.md)
28. [Resource limits](28-resource-limits.md)
29. [Readiness and supervision](29-readiness-supervision.md)
30. [Runtime artifact caching](30-runtime-artifact-caching.md)

## Understand exercises, grading, and access boundaries

31. [Versioned lab manifests](31-versioned-lab-manifests.md)
32. [Consistent source snapshots](32-consistent-snapshots.md)
33. [Immutable submissions](33-immutability-content-hashes.md)
34. [Reproducible grading](34-reproducible-grading.md)
35. [Behavioral tests and design rubrics](35-behavioral-tests-design-rubrics.md)
36. [Authentication](36-authentication.md)
37. [Authorization and ownership](37-authorization-ownership.md)
38. [Least privilege](38-least-privilege.md)
39. [Filesystem confinement](39-filesystem-confinement.md)
40. [Browser origins and preview isolation](40-browser-origins-preview-isolation.md)
41. [Secrets management](41-secrets-management.md)
42. [Prompt injection](42-prompt-injection.md)
43. [Progressive hint coaching](43-hint-coaching.md)
44. [Data minimization](44-data-minimization-offline.md)

## Prepare recovery and release

45. [Structured observability](45-structured-observability.md)
46. [Schema migrations](46-schema-migrations.md)
47. [Backups and legacy import](47-backups-legacy-import.md)
48. [Desktop packaging and updates](48-packaging-updates.md)
49. [Graceful shutdown](49-graceful-shutdown.md)
50. [Kubernetes workloads](50-kubernetes.md)
51. [kind clusters](51-kind.md)
52. [Helm charts](52-helm.md)
53. [Verification through complete user workflows](53-testing-verification.md)
54. [Performance measurement](54-performance-measurement.md)
55. [Web storage](55-web-storage.md)
56. [Component libraries](56-component-libraries.md)
57. [Signed software updates](57-signed-updates.md)
58. [Desktop launcher and service composition](58-desktop-service-composition.md)

## Keep this library current

Add a learning file whenever a new architectural concept enters the spec. Link the file here and link its related ADRs. Expand examples with real implementation evidence as each milestone is completed. Do not mark a feature implemented merely because its explanation exists.

Check all local links, decision references, required learning sections, and index coverage with `node scripts/check-desktop-docs.mjs` from the repository root. The checker validates document structure; it does not prove the design works.
