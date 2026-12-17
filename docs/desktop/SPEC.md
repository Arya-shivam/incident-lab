# Desktop specification and architecture decisions

Status: M1 complete on Windows. The desktop launcher opens the complete existing workbench on Windows. The Go migration of exercise execution, accounts and grading remains a separate milestone.

This file is the decision record for the desktop edition. The current Node application is the behavior reference, not an implementation of this target. The [learning index](../learning/README.md) explains each architectural concept separately.

## Product contract

Incident Lab lets learners practice writing code themselves. It supports two exercise modes.

- Machine coding and LLD: requirements plus minimal starting boilerplate. Project configuration, an entry point, and run commands are allowed. Domain classes, interfaces, algorithms, implementation stubs, and a suggested architecture are not supplied by default. The learner designs and implements them.
- Bug fixing: an existing project with a deliberate defect, reproduction evidence, and an observable recovery condition.

Both modes provide an editor, real terminal, saved files, checks, independent submission grading, history, and optional hint coaching. A browser preview is available only when the exercise runs a web application.

The AI cannot edit files or execute commands. Hints become more specific when the learner requests them. Reference solutions and full debriefs require a separate, explicit action after a graded submission or an acknowledged give-up action. The existing app has no give-up workflow; that action needs implementation before use.

Functional tests judge documented behavior. Design feedback uses a visible rubric and is distinguished from executable pass/fail assertions. An AI opinion alone does not fail a submission.

## Existing implementation and target

| Responsibility | Current implementation | Desktop target |
| --- | --- | --- |
| UI | React, Monaco, xterm, Vite in `apps/web/` | Reuse UI components inside Wails |
| Application backend | Fastify and TypeScript in `apps/api/` | Go modules in one desktop application |
| UI communication | HTTP, WebSocket, and server-sent events | Typed Wails calls and bounded events; isolated loopback HTTP for previews |
| Platform data | PostgreSQL in `apps/api/src/db.ts` | SQLite in the OS application-data directory |
| Jobs | PostgreSQL outbox and Redis/BullMQ in `apps/api/src/jobs.ts` | SQLite jobs and an in-process Go worker |
| Lab execution | Docker runner and runtime images | Preserve runtime behavior behind a Go Docker adapter |
| Exercise content | Versioned manifests, starters, graders, and solutions in `labs/` | Reuse existing content; extend the contract for machine-coding exercises |
| Kubernetes | Disposable kind clusters and Helm | Preserve separate practice and snapshot-grading clusters |
| Credentials | Platform environment variables | OS credential store for new desktop configuration |

No removal of the existing backend or data is authorized by this document alone. Legacy code is removed only after desktop behavior is verified. No permanent Node sidecar is part of the target desktop runtime. Node remains inside existing lab images where graders and file bridges require it.

## Deployment and ownership

```mermaid
flowchart TB
    subgraph Desktop[Desktop application on Windows]
        UI[React in WebView2: editor, terminal, history, hint chat]
        Go[Go host: authorization, workspace, jobs, grading, preview, hints]
        DB[(SQLite: profiles, attempts, snapshots, results, jobs)]
        Keys[OS credential store]
        UI <-->|Typed Wails calls and bounded events| Go
        Go <--> DB
        Go --> Keys
    end
    subgraph VM[Docker-managed Linux VM: WSL2 or Docker VMM]
        Engine[Docker Engine]
        Live[Practice containers and required databases]
        Files[(Persistent workspace volumes)]
        Grade[Disposable grading environment]
        Cluster[Owned kind clusters when required]
        Engine --> Live
        Live <--> Files
        Engine --> Grade
        Engine --> Cluster
    end
    Go <-->|Local Docker API| Engine
    Go <-->|HTTPS: approved context and hints| AI[Optional AI provider]
    Browser[External browser: untrusted exercise preview] -->|Loopback ticket; no Wails bridge| Go
```

The target deployment has these execution boundaries.

1. Windows runs the Go desktop host and WebView2 UI processes.
2. Go owns learner authorization, SQLite, file operations, jobs, preview access, terminal sessions, and AI tools.
3. Docker runs exercise containers inside its Linux VM. WSL2 and Docker VMM are supported candidates, subject to compatibility checks.
4. The optional AI provider receives selected context over HTTPS. It has no direct access to Docker or SQLite.

SQLite stores profiles, attempts, notes, messages, source snapshots, results, job records, and schema versions. Source snapshots initially live in SQLite so submission creation can commit them with a result and job in one transaction. Larger snapshot storage is reconsidered only after measuring real limits.

Docker volumes store working source, attempt database files, and runtime caches. The OS credential store holds provider keys. Exercise manifests, starters, and grader assets are packaged application content. Learner containers receive only the assets needed for practice, never reference solutions or private graders.

The desktop UI is trusted application content. Exercise previews are untrusted content and must not receive Wails bindings. Ordinary learner containers do not receive the Docker socket, host home directory, or personal kubeconfig. The infrastructure controller remains a separate privileged boundary when kind needs Docker control.

## Proposed module boundaries

These are planned modules, not files that exist today.

| Module | Owns | Does not own |
| --- | --- | --- |
| Desktop host | Window lifecycle, generated bindings, OS integration | Exercise rules |
| Catalog | Manifest parsing, language choices, exercise version | Attempts or Docker resources |
| Accounts | Learner sessions and ownership checks | Container creation |
| Workspace | Attempts, editable paths, saves, stop/resume/reset | AI output or grading verdicts |
| Terminal | Docker exec sessions, resize, bounded input/output | Shell reattachment guarantees |
| Jobs | Durable work, leases, retry policy, recovery | UI state |
| Grading | Snapshot capture, independent runs, results, cleanup | Modifying a submitted snapshot |
| Hints | Allowed reads, provider requests, hint policy | File writes, shell, grader access |
| Preview gateway | Loopback routing and revocable access tickets | Desktop bridge exposure |
| Storage adapter | SQLite transactions and migrations | Docker side effects |
| Runtime adapter | Docker and kind operations scoped by owner | Learner authorization policy |

Bindings expose explicit operations, not all exported Go methods. Authentication and ownership checks happen inside backend operations, even when the UI has already checked them. Reuse generated transport types where possible. Keep Docker and SQL types out of UI contracts.

## Core data model

- A learner owns attempts. An attempt pins an exercise version, language, and runtime version.
- An attempt owns notes, messages, working-resource identities, and submission history.
- A snapshot is a write-once source capture with a content hash and capture metadata.
- A result refers to one snapshot and records its check or submission kind, verdict, output, and grader version.
- A job records the operation, owner, attempt, optional result, status, attempts, lease, retry time, and error category.
- Resources carry installation, attempt, role, and optional result identifiers in names and labels.

Foreign keys enforce ownership relationships. Unique constraints enforce one active workspace per learner and reject duplicate active grading requests. SQLite configuration, locking behavior, and the exact schema are verified in milestone M2.

## Workflows and invariants

### Application startup

Open local storage, apply versioned migrations, register narrow desktop operations, and render the catalog. Docker and AI health checks run asynchronously. Missing Docker does not prevent reading history or configuring the app. Acquire a per-data-directory application lock so two desktop instances cannot independently manage the same jobs.

### Start or resume an attempt

Commit the attempt transition and a start job in one transaction. A worker ensures owned resources exist, seeds only a new workspace, starts dependencies, and waits for readiness. Repeated execution converges to the same resource identities. Resume preserves source and data. Kubernetes resume rebuilds a cluster from saved chart files, not previous imperative cluster mutations.

### Save and execute code

Validate the learner, attempt, and workspace-relative path. A successful save acknowledges a completed write. Reject traversal, escaping symlinks, protected files, and writes outside the owned workspace. The supervisor restarts supported application processes after source changes. Terminal commands execute as the runtime's unprivileged user. Terminal reconnection creates a new shell; shell-session reattachment is not promised.

### Capture and grade a submission

1. Wait for pending editor saves and acquire the attempt's source-capture lock.
2. Exclude new managed writes and pause all attempt processes that can mutate source.
3. Use a separate helper with read-only access to the workspace volume to copy permitted source. A bridge inside a paused container cannot perform the capture.
4. Resume the attempt in cleanup code and release the lock, including on failure. Startup recovery repairs an interrupted capture pause.
5. Commit the snapshot, queued result, and grading job together in SQLite.
6. Provision a fresh grading workspace and fresh exercise dependencies from that snapshot and pinned exercise assets.
7. Execute bounded private grading checks. Persist the result before removing disposable resources.

Terminal-only database mutations are excluded. A submitted fix must reproduce from source. Later edits never modify a recorded snapshot. Live Kubernetes checks inspect the practice cluster, while Kubernetes submission grading uses a different cluster.

Check results retain `queued`, `running`, `passed`, `failed`, and `unavailable`. Infrastructure failure produces `unavailable`, not a learner failure. Retry uses the same frozen snapshot. A new learner submission creates a new result.

### Ask for a hint

Flush relevant saves before gathering context. Combine the exercise brief, bounded conversation, requested hint level, and allowed read results. Backend tools may list files, read permitted source ranges, search literal text, and inspect bounded logs. Every tool call receives an independent ownership and path check. Treat code, logs, and provider output as untrusted data. Never put credentials, private graders, or reference solutions in model context.

Read-only permissions are enforced in code. Hint quality is a behavioral policy that needs curated evaluation; a prompt alone cannot guarantee spoiler-free output. The new machine-coding mode must not generate the learner's implementation through chat.

### Stop, reset, sign out, and close

Stop preserves source, notes, and results. Kubernetes stop deletes its disposable cluster and credentials. Reset requires explicit confirmation and replaces only the selected attempt's managed workspace. Sign out revokes terminal and preview access.

Window close offers a clear choice when work is active: keep the application in the background, or save and stop owned environments before exiting. Background execution must be visible and user-selected. Closing the window does not silently delete work or shut down Docker Desktop. Unrelated projects and other learners' environments are never stopped as a side effect.

## Architecture decisions

Each record contains the choice, reason, alternative, cost, and proof required. "Selected target" records a design choice, not completed implementation. Supersede a decision with a new record rather than silently rewriting its historical reason.

<a id="adr-001"></a>
### ADR-001: Manual coding is the product boundary

Status: accepted product requirement.

Choice: provide two exercise modes, minimal boilerplate for machine coding, and deliberate defects for debugging. AI provides hints only.

Reason: the learner must practice independent design and implementation. Prebuilt domain classes or AI edits remove that work.

Alternative: solution scaffolds and an AI coding agent. Rejected for this product.

Cost and proof: authors need explicit behavioral contracts and hint evaluation. Inspect each starter for domain implementation and verify that the coach cannot mutate or execute.

<a id="adr-002"></a>
### ADR-002: Wails, Go, and the existing React UI

Status: selected target, pending compatibility proof.

Choice: use Wails with a Go backend and reuse React, Monaco, and xterm. Pin the framework, Go toolchain, and dependencies during M1.

Reason: remove the permanent platform Node runtime while keeping the established editing experience. Wails integrates Go with web UI through generated bindings.

Alternatives: Electron is the faster low-change conversion. Tauri with Node retains the existing runtime; Tauri with Go adds a Rust host and helper lifecycle. A native UI requires an editor and terminal rewrite.

Cost and proof: Go porting delays feature parity. Verify WebView2, editor behavior, terminal streams, windows, and packaged startup. No speed or RAM advantage is claimed before measurement.

<a id="adr-003"></a>
### ADR-003: One modular desktop backend

Status: selected target.

Choice: use explicit Go modules in one application, with adapters for storage, Docker, and provider access.

Reason: one local app needs clear ownership but not separately deployed services.

Alternative: independently running backend services. Deferred until a demonstrated deployment need exists.

Cost and proof: a backend crash affects all modules. Verify recovery after process termination and ensure UI code does not own runtime side effects.

<a id="adr-004"></a>
### ADR-004: SQLite for platform records

Status: selected target, driver and durability configuration pending M2.

Choice: use an embedded SQLite database with foreign keys, short write transactions, a bounded writer policy, and verified backup support. Evaluate WAL mode during M2.

Reason: profiles and attempts are local application data. A separate PostgreSQL server adds setup and idle services.

Alternative: retain platform PostgreSQL. Exercise PostgreSQL databases remain unchanged where required.

Cost and proof: SQLite has one writer at a time. Test contention, crash recovery, account constraints, and backup restoration. Do not store the live database in a synchronized project folder.

<a id="adr-005"></a>
### ADR-005: Durable local jobs without Redis

Status: selected target.

Choice: commit jobs with application state in SQLite. An in-process worker uses leases, bounded retries, stable resource names, and startup reconciliation.

Reason: starting a container and recording that start cannot form one distributed transaction. Durable intent and repeatable operations handle the gap without a Redis service.

Alternative: retain BullMQ and Redis. A memory-only Go channel is insufficient because queued work disappears on exit.

Cost and proof: queue correctness becomes application code. Inject crashes before and after Docker side effects, expire leases, and prove duplicate execution cannot duplicate or delete unrelated resources.

<a id="adr-006"></a>
### ADR-006: Reuse Docker lab runtimes

Status: accepted compatibility requirement.

Choice: preserve Node, Go, Python, database, and Kubernetes exercise environments behind a Go runtime adapter.

Reason: language tools belong with exercise dependencies and existing graders. Users need not install each language on Windows.

Alternative: execute exercises directly on the host. Rejected for the initial release because dependency management and isolation behavior change.

Cost and proof: Docker and Linux virtualization remain prerequisites for execution. Verify complete exercise behavior on packaged builds, not only Docker connectivity.

<a id="adr-007"></a>
### ADR-007: Keep virtualization outside the application

Status: selected target, backend compatibility pending M8.

Choice: connect to a local Docker endpoint. Support WSL2 and evaluate Docker VMM. Do not bundle a hypervisor, switch backends, or require one VM per attempt.

Reason: Docker already manages a Linux VM on Windows. Owning that lifecycle adds installation and resource complexity.

Alternative: a custom VM manager or mandatory Docker VMM. Deferred.

Cost and proof: host setup still matters. Backend switching can make existing images and volumes unavailable. Verify Docker API behavior, networking, volumes, and kind on each advertised backend. Never promise automatic migration of Docker data.

<a id="adr-008"></a>
### ADR-008: Start exercise dependencies on demand

Status: selected target, artifact distribution pending M8.

Choice: keep catalog and history usable without running containers. Fetch required runtime artifacts when needed and reuse shared image layers and caches.

Reason: disk usage and active resource use depend on the selected exercise, not the whole catalog.

Alternatives: preinstall every runtime or start every service at desktop launch.

Cost and proof: first use requires progress, cancellation, and recovery. Runtime registry, digests, publishing, and offline transfer are unresolved. Until artifacts are published, local image builds remain the fallback.

<a id="adr-009"></a>
### ADR-009: Separate working files from immutable submissions

Status: accepted grading requirement.

Choice: use persistent working volumes and write-once snapshots stored with queued results. Capture source consistently before independent grading.

Reason: a result must refer to the code that was submitted, even if the learner keeps editing.

Alternatives: grade the live workspace or copy files without coordinating writers. Both can produce results for inconsistent or changing source.

Cost and proof: capture briefly interrupts source writers and requires recovery. Test concurrent terminal writes, editor saves, capture failures, symlinks, and a later edit after a passing submission.

<a id="adr-010"></a>
### ADR-010: Reproduce grades in fresh environments

Status: accepted compatibility requirement.

Choice: recreate dependencies from a snapshot and pinned lab assets. Keep grader assets outside the candidate workspace. Kubernetes snapshot grading creates a separate cluster.

Reason: grading must distinguish a reproducible source fix from a temporary live mutation.

Alternative: use the practice database or cluster as the final grading authority.

Cost and proof: grading consumes extra resources. Verify starter failures, reference passes, immutable results, infrastructure-unavailable classification, and cleanup after interruption. Functional passing does not prove the absence of all bugs.

<a id="adr-011"></a>
### ADR-011: Narrow backend operations and bounded streams

Status: selected target, transport details pending M1 and M3.

Choice: use typed calls for commands and queries, bounded events for progress, and a session-scoped transport for terminal bytes. Compare event batching with an authenticated loopback WebSocket if terminal throughput requires it.

Reason: UI code should not receive unrestricted Docker or host access. Logs and terminal output must not grow memory without bounds.

Alternative: broad generic command execution from the frontend or unbounded event queues.

Cost and proof: cancellation, ordering, resize, reconnect, and flow control need explicit contracts. Verify startup input delivery and high-output behavior. Wails exposure annotations alone are not authorization.

<a id="adr-012"></a>
### ADR-012: Preserve learner ownership

Status: accepted feature-parity requirement.

Choice: retain separate local learner accounts, backend ownership checks, and revocation of terminal and preview access. Carry compatible password hashes through import or require a documented reset.

Reason: a desktop package must not silently discard existing account and history separation.

Alternative: replace accounts with one anonymous profile. This changes an existing feature and requires an explicit product decision.

Cost and proof: desktop bindings need their own session model. Local profiles are not a security boundary against an administrator controlling the host. Verify cross-account access rejection and sign-out revocation.

<a id="adr-013"></a>
### ADR-013: Keep previews outside the desktop bridge

Status: accepted security boundary.

Choice: serve each attempt through a loopback-only authenticated gateway and open it in an external browser by default. Use revocable, scoped access. Never navigate the privileged desktop webview to exercise content.

Reason: intentionally broken exercise JavaScript must not call application bindings or read another attempt's preview state.

Alternative: render exercise pages directly in the privileged Wails window. Rejected.

Cost and proof: preview tickets, origin checks, methods, headers, and sizes need limits. Test malicious preview scripts, revoked sessions, and normal checkout requests.

<a id="adr-014"></a>
### ADR-014: Read-only hint tools and separate credentials

Status: accepted product boundary, provider details pending M6.

Choice: backend allowlisted tools inspect bounded candidate files and logs. Store new provider keys in the OS credential store. Keep secrets, graders, and reference solutions out of context.

Reason: practice requires learner-written changes. Provider requests should contain only context needed for coaching.

Alternative: AI shell access, edit tools, or provider keys in the renderer. Rejected.

Cost and proof: read-only tools can still disclose readable source and models can still spoil answers. Verify tool rejection, prompt-injection cases, cancellation, and hint-level behavior. Source distributions contain solutions; this is not an anti-cheating system.

<a id="adr-015"></a>
### ADR-015: Limits and explicit lifecycle controls

Status: selected target, numerical budgets pending measurement.

Choice: set container CPU, memory, process, log, and time limits. Make active work visible. Save and stop owned environments on an explicit exit action, or keep the host running in the background when selected.

Reason: exercises and graders can consume resources after a window closes. Limits make failures bounded and understandable.

Alternative: leave all limits implicit or stop the user's entire Docker installation.

Cost and proof: low limits can break valid compiles and Kubernetes. Measure idle, active, and grading scenarios separately. Verify cancel, close, restart, and preservation of unrelated Docker projects.

<a id="adr-016"></a>
### ADR-016: Incremental migration with executable parity gates

Status: accepted delivery approach.

Choice: finish and verify one milestone before the next. Reuse the current app as the reference. Remove each legacy API only after migrating its callers and validating the replacement.

Reason: a full Go rewrite can lose terminal, preview, ownership, and grading behavior while appearing to compile successfully.

Alternative: a single unverified replacement or a permanent dual-backend compatibility architecture.

Cost and proof: the existing app remains during migration. Each milestone has a visible acceptance check. No application behavior changes in M0.

<a id="adr-017"></a>
### ADR-017: Versioned storage and recoverable data import

Status: selected target, import format pending M2.

Choice: use ordered SQLite migrations, tested backups, and explicit legacy import. Preserve IDs and exercise versions, verify record relationships, and leave the original PostgreSQL data untouched.

Reason: a smaller app must preserve existing learning history. App upgrades and Docker backend changes can otherwise strand resources.

Alternative: automatic destructive conversion or copying only the SQLite main file while WAL writes continue.

Cost and proof: database import and working-volume migration are separate concerns. Import must report missing Docker volumes, avoid duplicates, and pass restore and rollback checks before release.

<a id="adr-018"></a>
### ADR-018: Package and measure the actual product

Status: selected target, release mechanism pending M9.

Choice: embed production UI and catalog assets, detect WebView2 and Docker, pin released runtime images, and verify a packaged Windows installation. Decide installer, signing, and update tooling from an M1 release spike.

Reason: developer-mode success does not prove installability, resource use, or update safety.

Alternative: publish a development launcher as the finished desktop app.

Cost and proof: image publishing and signing require distribution setup. Previous size and memory estimates are not budgets or benchmark results. Record measured installed size, download size, startup latency, process memory, VM memory, and runtime disk use separately.

<a id="adr-019"></a>
### ADR-019: Store one local practice draft

Status: implemented for M1.

Choice: save a single Go scratchpad in WebView2 local storage on each change. Offer a main.go export. Ship the URL shortener requirements with only an empty main function.

Reason: learners can resume after closing the window while the account and workspace layers are under development.

Alternative: wait for SQLite attempt storage or discard the draft on close.

Cost and proof: concurrent windows can overwrite the same draft. Profile removal clears it. Verify editing, reopening and exported bytes with desktop:verify. Preserve or migrate this draft when introducing accounts.

<a id="adr-020"></a>
### ADR-020: Use Mantine for the desktop dashboard

Status: implemented in the Windows UI.

Choice: use Mantine 8 AppShell and form controls with a dark theme and locally bundled Inter. Show coding and incident shortcuts together. Place difficulty counts beside sidebar filters to leave more vertical space for exercises. Compute difficulty counts from the embedded domain catalog. Keep incident severity separate and load Monaco only on editor entry.

Reason: the home screen needs navigation, filtering and a way to resume the local draft. Existing catalog data supports a difficulty breakdown without inventing completion statistics or adding a service.

Alternative: hand-build controls or import a full admin template with additional routing and chart dependencies.

Cost and proof: the component library adds CSS and JavaScript to startup. Check the packaged dashboard at 720, 800 and 1200 pixels, filter from the sidebar, focus search with Ctrl+K, and verify draft recovery with desktop:verify.

<a id="adr-021"></a>
### ADR-021: Verify Windows updates with a signed release manifest

Status: implemented locally. GitHub publication starts once the workflow reaches main.

Choice: publish a Windows x64 executable and a signed manifest together in each desktop release. Embed the Ed25519 public key and current build number. Check on startup and periodically, then install only when the user selects Install and restart.

Reason: public GitHub assets need no token in the app. The signature binds the build number, platform, size and hash. A separate process can replace the executable after the running app closes.

Alternative: distribute new installers for each update or rely on a download URL alone.

Cost and proof: the app needs a writable folder, Windows executable replacement must support recovery, and the release team must keep access to the signing key. Verify signature rejection, file tampering, version comparison and Windows replacement. The signed manifest does not supply Windows Authenticode.

<a id="adr-022"></a>
### ADR-022: Ship the existing workbench with the Windows launcher

Status: implemented for Windows.

Choice: embed an allowlisted archive of the web workbench source, extract it into the per-user cache and start the existing Docker Compose platform. Open the loopback workbench in a separate WebView window. Restrict Wails asset and runtime routes to the launcher window.

Reason: current accounts, attempts, terminals, logs and grading already work through the web platform. Reusing its local stack gives the desktop user those capabilities while the Go migration proceeds.

Alternative: require the user to wait for the migration to reach parity.

Cost and proof: full practice still requires Node.js and Docker Desktop. Prove an extracted bundle launches the sign-in page and reuses the existing Compose project. The desktop Compose override keeps its database and Redis ports internal to Docker.

## Sequential implementation milestones

M1 embeds a projection of public lab fields so the app can open offline without packaging grader files. Generated Wails bindings keep the React client aligned with Go. See the [Windows build guide](../../apps/desktop/README.md).

| Milestone | Deliverable | Acceptance evidence | State |
| --- | --- | --- | --- |
| M0 | Spec, reasoned decisions, one learning file per indexed concept, documentation checker | Local links, decision references, and complete index coverage pass | Complete |
| M1 | Windows Wails shell, existing React view, typed Go call, packaged build spike | Built executable opens and responds without Docker or AI; editor and bridge compatibility demonstrated | Passed desktop:verify on Windows 11 |
| M2 | SQLite, accounts, durable jobs, migrations, import design | Commit/rollback, restart, ownership, backup restore, duplicate job, and migration checks | Not started |
| M3 | One existing Node debugging lab | Edit, real terminal, reload, logs, preview, stop/resume/reset, and shell-startup behavior work | Not started |
| M4 | Immutable snapshot grading and history | Starter fails, reference passes, later edits preserve old result, infrastructure failure retries safely | Not started |
| M5 | One complete machine-coding exercise | Minimal boilerplate contains no domain implementation; learner-created files run and grade against a documented contract | Not started |
| M6 | Hint-only coach and credential storage | Allowed reads work, forbidden actions fail, hints avoid volunteered solutions, missing AI does not block practice | Not started |
| M7 | Remaining Node, Go, and Python parity | Every advertised starter and reference repair produces its intended verdict; all language variants retain their files | Not started |
| M8 | Kubernetes parity and runtime distribution | Live Helm recovery, isolated snapshot cluster, cleanup, Docker backend checks, resumable artifact acquisition | Not started |
| M9 | Install, update, import, lifecycle, and resource verification | Clean-machine install, full feature checklist, measured resources, backup restore, user data preserved | Not started |

## Decision and learning maintenance

Before implementing a new architectural choice, add or supersede its ADR in this file. Include its reason, alternatives, cost, and verification gate. Add a separate learning file when the choice introduces a new concept. Update the learning index and relevant milestone in the same change.

Use the documentation checker to detect missing files, broken local links, unindexed concepts, and invalid ADR references. Human review still checks architectural correctness and explanation quality.

## Open questions

- Which exact Wails and Go versions pass the packaged editor and terminal spike?
- Which SQLite driver meets packaging, licensing, backup, and durability requirements?
- What snapshot, log, stream, CPU, memory, and concurrency limits fit the actual workloads?
- Which registry distributes signed or otherwise authenticated pinned runtime images, and how are offline bundles imported?
- What exact machine-coding exercise and external grading contract ship first?
- Which installer, signing process, and update mechanism preserve data and support rollback?
- How does legacy account import preserve compatible password verification and report inaccessible workspace volumes?

## Evidence and external references

Repository evidence for the baseline is available in [the shared API contract](../../packages/shared/src/index.ts), [lab authoring types](../../packages/shared/src/lab-definition.ts), [job workflows](../../apps/api/src/jobs.ts), [preview gateway](../../apps/api/src/preview.ts), [account handling](../../apps/api/src/auth.ts), [runtime runner](../../apps/api/src/runner.ts), and [Compose configuration](../../compose.yaml).

External references describe dependencies, not proof that this desktop app is implemented.

- [Wails architecture](https://wails.io/concepts/architecture/) and [installation requirements](https://wails.io/quick-start/installation/).
- [SQLite use cases](https://www.sqlite.org/whentouse.html), [atomic commits](https://www.sqlite.org/atomiccommit.html), [WAL mode](https://www.sqlite.org/wal.html), and [online backup](https://www.sqlite.org/backup.html).
- [Docker resource limits](https://docs.docker.com/engine/containers/resource_constraints/), [volumes](https://docs.docker.com/engine/storage/volumes/), and [Docker VMM](https://docs.docker.com/desktop/features/vmm/).
- [kind design](https://kind.sigs.k8s.io/docs/design/initial/) and [Helm charts](https://helm.sh/docs/topics/charts/).
