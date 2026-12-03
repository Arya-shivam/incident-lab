REAL KUBERNETES: PODS READY, SERVICE UNREACHABLE

This is a terminal-only exercise, not a YAML simulation. Your disposable kind
cluster runs a real Node HTTP process, Deployment, Service and DNS. There is no
browser preview. The terminal has kubectl and Helm already configured for this
attempt; never copy, print, edit, or commit its external credential file.
Do not use your personal kubeconfig. The cluster context is kind-il-<attempt-id>.

1. Observe before changing anything

kubectl config current-context
kubectl get nodes
kubectl get pods,deploy,svc -n practice
helm list -n practice
kubectl describe service practice -n practice
kubectl get endpointslices -n practice -l kubernetes.io/service-name=practice -o yaml
kubectl logs deployment/practice -n practice --tail=20

The process listens on 0.0.0.0:3000. The Ready condition is produced by the
/readyz probe, using the named container port web. Trace the client-facing
Service port 8080 through targetPort to the process socket. An EndpointSlice
lists the selected pod addresses and destination port. What differs?

2. Request from INSIDE the cluster

The host terminal is not inside Kubernetes DNS. Run this one-line probe command
in the terminal. A timeout is the initial symptom, not evidence of a missing pod.
The Node image is already loaded into kind; the probe needs no image download.

kubectl run routing-probe -n practice --rm -i --restart=Never --image=node:22-bookworm-slim --image-pull-policy=Never -- node -e 'fetch(process.argv[1],{signal:AbortSignal.timeout(3000)}).then(async r=>console.log(r.status,await r.text())).catch(e=>{console.error(e.message);process.exitCode=1})' http://practice.practice.svc.cluster.local:8080/

Now try the pod IP directly, bypassing the Service:

POD_IP=$(kubectl get pods -n practice -l app.kubernetes.io/name=practice-http -o jsonpath='{.items[0].status.podIP}')
kubectl run routing-direct -n practice --rm -i --restart=Never --image=node:22-bookworm-slim --image-pull-policy=Never -- node -e 'fetch(process.argv[1],{signal:AbortSignal.timeout(3000)}).then(async r=>console.log(r.status,await r.text())).catch(e=>{console.error(e.message);process.exitCode=1})' "http://$POD_IP:3000/"

If a terminal disconnect leaves a probe behind, remove only that pod:
kubectl delete pod routing-probe routing-direct -n practice --ignore-not-found

3. Make the durable repair

Edit and save chart/values.yaml. Keep the public Service port 8080, selector,
readiness and liveness probes. Fix the destination port rather than bypassing
the Service. Editing a file does NOT automatically change Kubernetes resources.
Inspect the rendered chart, then apply it:

helm template practice ./chart -n practice
helm upgrade --install practice ./chart -n practice
kubectl rollout status deployment/practice -n practice --timeout=45s

Repeat the Service probe. It should return HTTP 200 and JSON identifying the
practice service. The /readyz and /livez paths must also work through port 8080.

4. Check live state, then submit saved state

Check creates a short-lived request pod and tests the CURRENT live cluster.
Submit creates a separate disposable cluster from your SAVED chart snapshot.
A kubectl patch can make Check pass without making Submit pass. Save the chart
repair and apply it so both describe the same working system. The request pod
used by grading is removed after the check.

TEARDOWN AND OWNERSHIP

Stop deletes this attempt's kind node and revokes its Kubernetes credentials.
Your workspace files survive. Resume provisions a new cluster and installs the
saved chart: live-only changes, kubectl-created objects, logs and pod data do not
survive. Reset also discards your workspace edits and restores starter files.
Submissions use another owned cluster and tear it down after grading. Unrelated
kind clusters and the shared Docker network named kind are never deleted.

This app is trusted personal local practice, not a hostile multi-tenant sandbox.
The learner container has no Docker socket, but kind nodes are privileged Docker
containers. One node is capped near 1.5 GiB after creation; Docker Desktop still
needs headroom for the API, runtime, other containers and startup. Free disk space
and image access are required. Provisioning fails and cleans up after about
180 seconds rather than silently substituting simulated Kubernetes.
