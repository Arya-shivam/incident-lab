# Running process, failing readiness

Dispatch API starts without crashing, but the service endpoint and readiness probe cannot reach it. Investigate the relationship between the listening socket, the advertised container port and the service target port. Keep the service contract at port 3000; do not remove probes or replace them with unconditional success.

## Local runtime

Entrypoint: node server.mjs. This imports chart/files/app.mjs, which reads chart/files/config.json. Explicit application configuration takes precedence over HOST/PORT; defaults are 0.0.0.0:3000 when configuration omits those fields. DATABASE_URL uses PostgreSQL 16. No application tables are required: readiness executes SELECT current_database(). pg is preinstalled.

The runtime supervisor keeps the container and terminal alive even when the expected port is unhealthy. Saving config or source restarts the entrypoint automatically. Read the process logs, save the fix, then retry curl. Do not start another background copy: port collisions can obscure your evidence. Private checks launch the saved snapshot from scratch, using the same default entrypoint.

- GET /livez: 200 {live:true}, independent of the database.
- GET /readyz and /health: real database check, 200 when reachable or 503 when unavailable. Response includes the actual bound port and database name.
- GET /: application identity and the bound port.

## Investigate

```sh
ps -ef
cat chart/files/config.json
cat chart/values.yaml
curl --max-time 2 -i http://localhost:3000/livez
# Compare the log's listening port with the service and probe configuration.
node --input-type=module -e 'import {readFile} from "node:fs/promises"; const c=JSON.parse(await readFile("chart/files/config.json","utf8")); console.log(await (await fetch("http://127.0.0.1:"+c.port+"/readyz")).json())'
```

## Kubernetes and Helm mapping

chart/ is a real Helm v3 chart: Deployment, Service, probes, configuration ConfigMap, and an isolated disposable PostgreSQL deployment. Its ConfigMap mounts the same app.mjs and config.json used locally. values.yaml declares the service and container ports, not the process's listening socket. A ConfigMap checksum annotation rolls the deployment on Helm upgrades.

No Kubernetes cluster or Helm installation is required for the Docker-based check. If you separately have a local cluster and Helm installed on your host:

```sh
helm template dispatch ./chart
# First make incident-lab-runtime:local available to your cluster (Docker Desktop shares its local image store).
helm upgrade --install dispatch ./chart --wait --timeout 2m
kubectl get pods,svc
kubectl describe deployment dispatch-app
kubectl logs deployment/dispatch-app
kubectl port-forward service/dispatch-app 8080:80
curl -i http://localhost:8080/readyz
```

The chart uses local-only credentials and ephemeral database storage; it is a learning environment, not production infrastructure. Checks exercise application traffic and both health endpoints through port 3000 without changing your live workspace.
