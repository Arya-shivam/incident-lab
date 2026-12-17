# Incident Lab

A local debugging workbench for separate learner accounts: choose a deliberately broken repository, investigate an incident, edit real files, use a real terminal, and submit a source snapshot for independent grading. The AI assistant can inspect saved files and logs but cannot edit or execute shell commands.

## Quick start

Install Node.js 22+ and start Docker Desktop or Docker Engine with Compose in Linux-container mode. Download or clone the source and run from the project folder:

```sh
node scripts/lab.mjs
```

Open **http://127.0.0.1:4310**. No host `npm install` is needed. The launcher builds the base lab image when missing, builds and starts the Compose app, and prints a generated local password once if there are no accounts. Existing credentials and attempts are preserved. To attach old, unowned attempts to a new account, see [Create learner accounts](#create-learner-accounts).

Use `node scripts/lab.mjs --all-runtimes` for Go, Python, and live Kubernetes labs. Stop active workspaces from the app, then run `node scripts/lab.mjs stop` to stop the platform without deleting its data.

## Prerequisites

- Node.js 22 or newer and npm.
- Docker Desktop using Linux containers, or Docker Engine on Linux.
- WSL2 is recommended for Linux development on Windows. The browser remains a normal Windows browser; WSL2 is not embedded in the application.
- Optional: an OpenAI API key for AI chat. Without one, the rest of the application works and chat explains the missing configuration.
- For Go, Python, and live Kubernetes labs, build their optional runtime images with `npm run runtime:build`. None of these tools needs to be installed on the host.
- Keep several gigabytes of free disk space for compiler caches, image extraction, and disposable nodes; roughly 10 GB of headroom is recommended. A Kubernetes snapshot submission briefly runs a separate grading cluster alongside the live practice cluster.

## Start in development

Run from the project root:

```sh
npm install
# Optional: copy .env.example to .env and fill in OPENAI_API_KEY.
docker compose up -d postgres redis
npm run runtime:build
npm run dev
```

Open **http://127.0.0.1:5173**. The API listens on port 4310. PostgreSQL and Redis use host ports 55432 and 56379 to avoid the common default ports.

The first runtime build downloads container dependencies plus checksum-verified kubectl and Helm clients. No personal kubeconfig, Docker socket, or host home directory is mounted into a lab.

Use either the Windows toolchain with Docker Desktop or the Linux toolchain inside WSL2. Avoid sharing the same node_modules installation between Windows and Linux; install dependencies using the environment where Node will run.

## Run the built application

```sh
npm run build
npm start
```

Open **http://127.0.0.1:4310**. Keep the Compose database and Redis services running.

Or run the platform in Docker:

```sh
npm run runtime:build
docker compose --profile app up --build -d
```

Open **http://127.0.0.1:4310**. Do not run the native API and containerized API simultaneously against the same local ports.

## Create learner accounts

Start PostgreSQL before creating an account. There is no public registration. Each command prints a generated password once; give it only to the account holder.

```sh
npm run account:create -- you@example.com
```

If you run the full Compose app and do not have Node installed on the host:

```sh
docker compose --profile app exec app node apps/api/dist/create-account.js you@example.com
```

On an upgrade from a version without accounts, add `--claim-legacy` **when creating your own account** to attach all existing unowned attempts to it. Never use this option for another learner. Without it, old history stays private and unassigned. If an old workspace was stopped during the preview migration, choose **Resume** in History; it reuses the saved files.

Use the printed email and password at the workbench URL. Sign-out closes terminals and revokes previews for that browser session. It does not stop the workspace.

## Exercises

**Practice** opens directly into two views:

- **Domain Labs:** focused exercises covering backend, databases, caching, frontend, and DevOps. Filter by domain, language, or tool. The ordered Go path keeps its six lessons and tracks passing submissions. Live Kubernetes Service-routing practice is a DevOps lab.
- **3 AM Incidents:** cross-domain investigations that start from an alert and customer impact. The catalog and search don't expose the affected domain or stack. The first incident, **Checkout is timing out after tonight's release**, uses a real storefront, Node service, and seeded PostgreSQL.

Both views share the same workbench. **History** reopens attempts and submissions. **Environment** shows setup details; missing optional images do not block unrelated labs. Leaving the workspace saves files and notes without stopping the environment, and restores the browse filters.

The editor saves actual container files. Supervised services restart after saved source changes, including the whole `go run` process group. Terminal-only lessons intentionally have no application preview. The terminal runs as the unprivileged node user. Go compilation and `go test` run inside the Go image with writable caches scoped to the attempt outside the source workspace.

### Solve in your language

Find **Merge overlapping bookings** in Domain Labs. Choose **JavaScript**, **Go**, or **Python** beside **Open lab**. You get a language-specific starter, but the same HTTP contract and behavioral grader. The language filter includes every lab that offers that language.

The selected language belongs to the attempt. **Resume** keeps its files; **Reset** restores that language's starter. To solve the same question in another language, stop the current workspace and open a new attempt from Practice. **History** distinguishes the attempts by language.

### Checks and submission

- **Run checks** evaluates saved source in a fresh environment for Node and Go labs.
- **Check live cluster** inspects the currently running Kubernetes deployment and makes real in-cluster service requests. It does not prove that unsaved Helm changes can be reproduced.
- **Submit snapshot** records a diff and grades the saved source independently. Kubernetes submission creates a separate disposable grading cluster from the saved chart, then deletes it.
  After a graded submission, choose **Reveal debrief** for the diagnosis and curated references, or retry without reading them. Infrastructure failures say **Couldn’t grade** and can retry the same snapshot rather than counting as a learner failure.
- Later edits do not change an existing submission snapshot.
- Snapshot grading starts with fresh service/cluster data. Persist database/schema and Helm fixes in repository files; terminal-only mutations are not part of a source submission.
- Checks and reference solutions are not placed in the live candidate workspace or exposed through AI tools.
- Functional grading proves the scenario's assertions, not the absence of every possible bug.

### Checkout replay

From **Practice → 3 AM Incidents**, take the checkout case and run `node replay.mjs` in its Terminal. The replay drives two bursts of 30 real checkouts with the same carts each run and unique order keys. Use **Replay** in the evidence panel to compare recent completed runs from application logs. Use the replay ID to trace individual requests in **Container logs**. Preview opens a storefront for manual checkout, not a load generator.

The grader measures order and price correctness, duplicate handling, logical PostgreSQL work, and the client's send budget. Replay latency is useful evidence but not a laptop-speed grading threshold.

### Stop, resume, reset

- One active workspace per account. Multiple accounts can have running workspaces at the same time.
- **Stop** stops Node/Go containers while retaining workspace and service volumes. For Kubernetes, it also destroys the disposable cluster and invalidates its credentials; saved source, notes, and history remain.
- **Resume** restarts Node/Go environments. Kubernetes Resume creates a new cluster from saved chart files; ad-hoc `kubectl edit` changes are not preserved.
- **Reset** requires confirmation and restores the starter, including a fresh broken cluster for Kubernetes. Saved submissions, history, and notes remain.
- Closing the browser does not stop a lab. Use Stop to release its running resources.
- Terminal reconnection opens a new shell. Background application processes survive while the environment is running, but shell-session reattachment is not implemented.
- Redis-backed jobs use an outbox, idempotent resource names, and retry recovery. Startup reconciles previously running attempts with Docker state.

## AI setup and permissions

Create `.env` from `.env.example`, set `OPENAI_API_KEY`, and restart the API. Optional variables are `OPENAI_MODEL` and `OPENAI_BASE_URL` (an OpenAI-compatible Chat Completions API endpoint).

The assistant receives the incident brief, recent conversation, and the outputs of these backend tools only:

- list_files
- read_file, bounded by line range and output size
- search_code, literal text search
- read_logs, recent bounded application output

There is no file-writing, arbitrary shell, grading-solution, or Docker-control tool. Both HTTP and in-container file checks restrict paths to the editable workspace; dependency directories and escaping symlinks are rejected. Repository text and logs are treated as untrusted model input. Credentials stay in the platform process, not the browser or lab environment.

Chat sends tool activity as it completes and sends the answer once the provider returns it; model-token streaming is not implemented. Provider failures are shown rather than replaced with canned answers.

The interface reads saved files. Finish saving before requesting AI context, checks, or submission. Do not put personal credentials in exercise files or logs; read-only access can still disclose readable content to the configured model provider.

For the Docker deployment, changing `.env` requires recreating the application container so the new environment is applied:

```sh
docker compose --profile app up -d --force-recreate app
```

Restarting an existing container alone does not reload Compose environment values.

## Kubernetes and Helm practice

### Automatic clusters inside the app

Build the runtimes with `npm run runtime:build`, select **Domain Labs → DevOps**, and open **Pods ready, Service unreachable**. The API creates a uniquely named kind cluster and installs the broken Helm release. Initial provisioning downloads/imports the pinned node and workload images and can take several minutes.

The default node image is pinned by digest to Kubernetes 1.34.11, a [supported image for kind 0.33.0](https://github.com/kubernetes-sigs/kind/releases/tag/v0.33.0). `KIND_NODE_IMAGE` can override it. Workload image export selects the Docker daemon's platform before import, avoiding incomplete multi-platform indexes.

The workspace displays the real cluster/context name. Its shell receives only that cluster's kubeconfig at `/run/cluster/config` through a read-only volume. This path is outside the editor, source snapshots, and AI file tools. The controller alone receives the Docker socket; neither the learner terminal nor graders receive it. No personal kubeconfig is read or mounted.

Use real terminal commands:

```sh
kubectl config current-context
kubectl -n practice get pods,services,endpointslices
kubectl -n practice describe service practice
helm -n practice get values practice
helm upgrade --install practice ./chart -n practice --create-namespace
```

Use **Check live cluster** for operational feedback, then **Submit snapshot** to prove the saved chart reproduces recovery independently. Stop deletes the live cluster, Resume reconstructs it, and Reset restores the broken starter. Cluster creation failures and resets clean up only exactly owned cluster names and resources. The shared kind network and unrelated clusters are not deleted.

These are trusted local practice clusters. kind nodes are privileged Docker containers, and cluster-admin credentials allow powerful actions within them; this is not hostile-code isolation. Never use a production cluster or credentials.

### Optional standalone chart practice

The older `infra/helm/incident-target` kit also works independently. If you want to manage that separate exercise directly from the host, install kind, kubectl, and Helm there:

```sh
kind create cluster --name incident-practice --config infra/kind.yaml
kubectl --context kind-incident-practice cluster-info
helm --kube-context kind-incident-practice upgrade --install practice infra/helm/incident-target --namespace incident-practice --create-namespace
kubectl --context kind-incident-practice -n incident-practice rollout status deployment/practice
kubectl --context kind-incident-practice -n incident-practice port-forward service/practice 8080:8080
```

Open http://127.0.0.1:8080. The target uses a real Node HTTP server, Deployment, Service, probes, resource limits, ConfigMap, and restricted pod security settings.

Inject one incident at a time:

```sh
# Ready pods, but service requests fail.
helm --kube-context kind-incident-practice upgrade practice infra/helm/incident-target -n incident-practice -f infra/helm/incidents/wrong-service-port.yaml

# Restore healthy values.
helm --kube-context kind-incident-practice upgrade practice infra/helm/incident-target -n incident-practice --reset-values

# Running container, failing readiness probe.
helm --kube-context kind-incident-practice upgrade practice infra/helm/incident-target -n incident-practice -f infra/helm/incidents/bad-readiness.yaml
```

Investigate with `kubectl describe`, `kubectl logs`, `kubectl get endpointslices`, `helm get values`, and `helm get manifest`, always specifying the practice context/namespace. Repair the configuration with a Helm upgrade and verify recovery.

When finished, stop port-forwarding and delete only the disposable practice cluster:

```sh
kind delete cluster --name incident-practice
```

This standalone cluster is independent of browser-managed attempts. The platform itself remains Docker-backed; it is not installed into your exercise cluster.

## Development checks

```sh
npm run typecheck
npm test
npm run build
```

Permission regression tests cover workspace traversal and exact browser-origin matching. CI also builds the runtime and validates Helm rendering. Docker-backed exercise checks require the local services and runtime image.

## Desktop migration and learning

The [desktop specification](docs/desktop/SPEC.md) records the proposed Wails and Go architecture, decision reasons, verification gates, and implementation progress. The [learning index](docs/learning/README.md) explains each design concept in a separate file. The [Windows MVP](apps/desktop/README.md) includes offline briefs and a Go scratchpad. The full web application uses the stack below.

Run `node scripts/check-desktop-docs.mjs` to check documentation links and coverage.

## Structure

```text
apps/api/          Fastify API, PostgreSQL persistence, workflows, Docker runner, AI gateway
apps/web/          React catalog, debugging workspace, terminal, chat, review
packages/shared/   HTTP/WebSocket types and lab-authoring contract
labs/             Versioned scenarios, starter files, private graders and solutions
runtime/          Unprivileged execution image, file bridge, restart supervisor
infra/            Disposable Kubernetes cluster and Helm practice chart
scripts/          Cross-platform local launcher
site/             Static public landing page, independent of the workbench
motion/           Editable HyperFrames launch sequence
```

Add a lab by following `packages/shared/src/lab-definition.ts` and creating `labs/<id>/lab.json`, `starter/`, `grade.mjs`, optional `private/` grading assets, and `solution/` replacements. There is no central catalog JSON. To publish a 3 AM Incident, add spoiler-free `incident: { alert, impact, severity? }` metadata; keep the explanation and optional debrief `resources` out of learner-facing materials. Verify the advertised starter failure and reference fix before publishing an exercise.

To offer multiple languages for one standalone Domain Lab, keep the primary `language`, `runtime`, `entrypoint`, `starter/`, and `solution/` at the lab root. List alternate `{ language, runtime, entrypoint }` records in `variants` and put their files in `variants/<lowercase-language>/starter/` and `solution/`. All choices share the same manifest, services, and root grader. Prefer black-box checks over a shared interface such as HTTP; prove each starter fails the expected behavior and each reference repair passes.

## Landing page and source release

The project source is [MIT-licensed](LICENSE). Publishing the source also publishes the sample fixes and graders under `labs/`; they are only hidden in the learner interface, not from someone reading the checkout. Keep `.env`, `.data/`, and generated build output out of a public repository.

Before publishing, run `node scripts/package-source.mjs` from the project root with `tar` available. It refreshes the landing page’s downloadable source archive from the launcher, app, runtimes, and labs. It does not include `.env`, local data, build output, or dependencies. Refresh the archive whenever the downloadable version changes.

Deploy **only `site/`** to Vercel, Netlify, or another static host. Use that directory as the site root; no build command or API keys are needed. Visitors can read the example, download the archive, and start the app on their own machine. The local workbench link does not open a hosted runner.

To preview the landing page after `npm ci`, run `npx --no-install vite site --host 127.0.0.1 --port 4177`. To open the editable silent launch sequence, run `npm --prefix motion run dev -- --background`. The sequence uses cropped Incident Lab workbench screenshots. The page's bundled Google Sans Flex and Google Sans Code fonts are [OFL-licensed](site/assets/fonts-OFL.txt).

The page is plain HTML, CSS and JavaScript with no dependencies. `site/trace-data.mjs` holds one recorded replay of the checkout lab before and after its reference fix. If you record a new run, update the matching figures in `site/index.html`. The visual direction and its source are in [docs/design](docs/design/tasteskill.dev.md), with live samples in [taste/tasteskill](taste/tasteskill/index.html).

## Security and operating limits

This is a trusted, loopback-only development tool—not a public code execution service. Sign-in and account ownership protect the API and history; they do not make the privileged Docker runner safe for untrusted learners. Do not expose this stack to the internet, including behind a login, VPN, or public tunnel. A shared hosted release needs a separate execution boundary for untrusted code.

The local Compose credentials are development credentials. Do not reuse them for production. Lab containers no longer publish browser ports. The **Preview** button opens a separate `<attempt-id>.localhost` origin on port 4311 (configurable by `PREVIEW_PORT`) with access tied to your signed-in session. Never reuse real cluster credentials inside an intentionally broken lab.

Stopping the platform with `docker compose down` retains platform volumes. Do not use `down -v` unless you intend to delete platform history and database state. Exercise volumes are managed separately by the runner; Reset deletes only the selected attempt's managed environment.

## Initial implementation verification

- TypeScript checks, six permission/terminal-startup regression tests, and application builds passed.
- All five broken starters failed their intended assertions; all five reference fixes passed in fresh grading environments.
- Real terminal execution, file-path rejection, notes, stop/resume/reset, and submission review were exercised.
- A fix was entered and saved through Monaco, checked, and submitted through the browser. A later source edit left the earlier snapshot diff and passing result unchanged.
- The live frontend preview retained the newer search result after the older request completed.
- Catalog and workspace were inspected in Chromium at 1440, 768, and 390 pixels. Monaco syntax-token colors are intentionally exempted from the application accent-color rule.
- The final platform image built and ran under Compose. Its API provisioned a fresh lab and executed a command from the browser terminal.
- AI tool execution was checked through a local HTTP protocol fixture: real workspace reads succeeded, traversal and an unauthorized write tool were rejected, and files remained unchanged. A live model response was not tested because no API key was configured.
- Helm lint and healthy/broken-readiness template rendering passed. No live Kubernetes practice cluster was created.

Verification-only attempts were removed. A fresh, unsolved backend incident is left ready for personal practice.

## Go and Kubernetes verification

- Verified on Windows x64 with Docker Desktop's WSL2 Linux engine, Go 1.27.4, kind 0.33.0, and Kubernetes 1.34.11.
- All six Go starters compiled and failed behavioral assertions; all six reference repairs passed, including real PostgreSQL rollback, the race detector, HTTP requests, graceful shutdown, and Helm rendering.
- The real Go HTTP preview served the starter, restarted its whole `go run` process group after a saved repair, and served the corrected status, headers, and body on the same port.
- A Go repair was entered through Monaco, executed in the browser terminal, and submitted successfully. Catalog progression changed from 0/6 to 1/6 only after the passing submission.
- A real kind cluster reproduced ready Pods with broken Service traffic. Applying the saved Helm repair passed actual in-cluster requests.
- Stop removed cluster nodes; Resume rebuilt the repaired chart; Reset restored the broken starter. Independent snapshot grading passed in a separate cluster and removed it without disturbing the live or unrelated resources.
- Kubernetes workspaces received read-only credential mounts, not the Docker socket. Absolute and symlinked AI/file-bridge reads of kubeconfig were rejected; snapshots excluded the symlink.
- The packaged Compose app provisioned a cluster through the browser. A Monaco values edit, real Helm upgrade, live check, and independent snapshot submission all passed; Stop required its native confirmation and removed the live cluster.
- Go catalog and Kubernetes workspace layouts were inspected at 1440, 768, and 390 pixels without document overflow, including long cluster contexts on mobile.
- Final backend TypeScript checks and the production image build passed. No live AI-provider response was tested because no API key was configured.
- The production build's `npm ci` reported seven dependency advisories, including two high-severity advisories. These remain unresolved; this application is for trusted local use, not public deployment.

Verification-only attempts, results, jobs, and owned environments were removed. The existing personal backend attempt and its saved data were retained; no practice cluster is left running.

## Practice and checkout verification

- The packaged app shows twelve Domain Labs, six lessons in the Go path, and one 3 AM Incident. Incident search excludes hidden stack and solution fields.
- Checkout's starter failed both the database-cost and request-send budgets. Each partial repair failed the other budget. The full repair passed both and preserved pricing, HTTP receipts, and order idempotency.
- One browser replay went from 35/60 confirmations, 25 timeouts, and 95 extra sends to 60/60 confirmations with no timeout or extra send. Measured p95 was 595 ms versus 137 ms on that run; these timings are not grade thresholds.
- Browser verification exercised a terminal replay, real preview checkout, Monaco repair, guarded Back with a saved note, immutable submission, opt-in debrief, direct History review, and Stop with the submission retained. The shell stayed connected across phone workspace tabs.
- Catalog inspection at 1440, 768, and 390 pixels reported no failures or warnings. The packaged build, API typecheck, and eight existing backend tests passed. A stopped isolated PostgreSQL dependency produced an unavailable grade rather than a learner verdict.
- This checkout run used the Node runtime. Go and live Kubernetes runtime images were not installed in the verification environment for this update; build them with `npm run runtime:build` to launch those labs. The earlier Go and Kubernetes results above apply to their prior verification.

## Multi-language verification

- JavaScript, Go, and Python each shipped with a starter that failed the same HTTP grader and a reference repair that passed it in a fresh grading environment.
- Python Resume preserved the saved repair, Reset restored the Python starter, and the earlier passing snapshot remained in History. The browser picker was exercised at 1440, 768, and 390 pixels, and a real Python workspace served its health response from the browser terminal.
