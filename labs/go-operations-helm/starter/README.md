# Operate and package a service

Configuration is input: parse it once at startup and fail clearly before binding a socket. http.Server.Close aborts active requests; Shutdown closes listeners, drains active requests, and waits within a fresh timeout context. Do not pass an already-cancelled signal context into Shutdown.

This lesson has no Docker socket and no Kubernetes credentials. You will run a REAL local service and package/render a REAL Helm chart. For actual disposable cluster deployment, continue in the Kubernetes track. Rendering is not proof that a cluster accepted a workload.

## Service contract

Load(getenv) returns Config. HOST defaults to 0.0.0.0, PORT to 3000, MESSAGE to Go service, and SHUTDOWN_TIMEOUT to 5s. Nonempty values override defaults. PORT must be an integer 1–65535. SHUTDOWN_TIMEOUT is a positive Go duration (for example 250ms or 5s), at most 30s. Invalid configuration returns an error rather than silently defaulting.

GET / responds with JSON {"message":<configured value>}. GET /health returns 200 JSON {"ok":true}; unknown paths return 404. The main executable honors HOST/PORT and SIGTERM/SIGINT.

Serve(ctx, listener, cfg, handler) owns the listener. A nil handler uses production routes; a custom handler lets tests coordinate real in-flight HTTP requests. On cancellation stop accepting, drain active handlers up to cfg.ShutdownTimeout, then return nil after a clean drain. On timeout forcibly close connections and return an error matching context.DeadlineExceeded. Return other listener/serve errors. Always finish cleanup before returning.

## Helm contract

chart/ must package with helm package and render from the resulting archive. JSON manifests in .yaml files are intentional: JSON is valid YAML and can be inspected with the standard library.

- Values replicaCount, image.repository/tag/pullPolicy, service.port, config.message, and config.shutdownTimeout configure the rendered resources.
- ConfigMap exports HOST, PORT, MESSAGE, SHUTDOWN_TIMEOUT. PORT, Deployment containerPort, and Service port agree with service.port. Service targetPort resolves to the named http container port.
- Deployment envFrom references that ConfigMap. Both HTTP probes reach /health on the named http port. Service selectors match Pod labels.
- Keep non-root settings, modest resource requests/limits, config checksum rollouts, and terminationGracePeriodSeconds longer than the maximum supported 30s drain.

## Tasks

1. Run curl -s http://localhost:3000/. Compare Load with the environment contract and add table-driven configuration tests.
2. Start a separate process: HOST=127.0.0.1 PORT=3002 MESSAGE='learning Go' SHUTDOWN_TIMEOUT=2s go run ./cmd/server. Visit port 3002, then stop it. The workspace's automatic process already owns 3000.
3. Fix Serve using Shutdown, a new background-derived timeout, and Close only when draining fails. Write a real TCP test whose handler waits on a channel; cancel the server, release the handler, and verify the client receives its complete body.
4. Run helm template lesson ./chart and helm template lesson ./chart --set service.port=3210 --set-string config.message='configured Go'. Trace every hop from ConfigMap to listener to Service and probes. Fix templates so overrides really propagate.
5. Run helm package ./chart --destination /tmp/go-chart, then helm template lesson /tmp/go-chart/go-service-0.1.0.tgz. Run GOTOOLCHAIN=local GOFLAGS=-mod=mod go test ./..., then Check.

## Optional live handoff (outside this workspace)

The Dockerfile builds a real static server. On your host with Docker, build docker build -t incident-lab-go-service:local .; load that image into your own disposable kind cluster with kind load docker-image incident-lab-go-service:local --name <your-cluster>; then helm upgrade --install lesson ./chart --namespace go-learning --create-namespace. These commands are for your own host/cluster, not this lab container. The Kubernetes track supplies its own supported live exercises and does not automatically import this workspace. Never assume helm template proves live readiness.

Private checks compile/run the actual executable, test real TCP graceful/forced shutdown with channel barriers, and render the packaged chart with custom values. They do not contact a live cluster.
