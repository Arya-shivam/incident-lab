import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';

const namespace = 'practice';
const pod = `grade-probe-${randomUUID().slice(0, 8)}`;
function kubectl(args, timeout = 10000, input) {
  return execFileSync('kubectl', ['--request-timeout=8s', '-n', namespace, ...args], {
    encoding: 'utf8', timeout, maxBuffer: 128 * 1024, input,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}
let failed = false;
function check(title, fn) {
  try { fn(); console.log(`PASS ${title}`); }
  catch { failed = true; console.log(`FAIL ${title}`); }
}
try {
  kubectl(['rollout', 'status', 'deployment/practice', '--timeout=35s'], 40000);
  console.log('PASS practice Deployment becomes available with working readiness probes');
  const probe = {
    apiVersion: 'v1', kind: 'Pod', metadata: {name: pod, namespace},
    spec: {
      restartPolicy: 'Never', automountServiceAccountToken: false,
      securityContext: {runAsUser: 1000, runAsGroup: 1000, runAsNonRoot: true},
      containers: [{
        name: 'request', image: 'node:22-bookworm-slim', imagePullPolicy: 'Never',
        command: ['node', '-e', 'setInterval(() => {}, 1000)'],
        resources: {requests: {cpu: '10m', memory: '32Mi'}, limits: {cpu: '200m', memory: '64Mi'}},
        securityContext: {allowPrivilegeEscalation: false, readOnlyRootFilesystem: true, capabilities: {drop: ['ALL']}},
      }],
    },
  };
  kubectl(['create', '-f', '-'], 10000, JSON.stringify(probe));
  kubectl(['wait', '--for=condition=Ready', `pod/${pod}`, '--timeout=20s'], 25000);
  // Actual in-cluster requests traverse DNS, the Service and its selected pods.
  // Workspace strings, host port-forwards and readiness alone cannot pass.
  for (const [path, expected, title] of [
    ['/', {service: 'practice', message: 'Service routing works'}, 'Service port 8080 serves the real application response'],
    ['/readyz', {status: 'ok'}, 'Service reaches the readiness endpoint'],
    ['/livez', {status: 'ok'}, 'Service reaches the liveness endpoint'],
  ]) {
    check(title, () => {
      const script = `
        const response = await fetch(${JSON.stringify(`http://practice.practice.svc.cluster.local:8080${path}`)}, {signal: AbortSignal.timeout(2500)});
        if (response.status !== 200) throw new Error('HTTP response was not 200');
        const actual = await response.json();
        const expected = ${JSON.stringify(expected)};
        for (const [key, value] of Object.entries(expected)) if (actual[key] !== value) throw new Error('Unexpected response');
      `;
      kubectl(['exec', pod, '--', 'node', '--input-type=module', '-e', script], 6000);
    });
  }
} catch {
  failed = true;
  console.log('FAIL cluster preparation: practice Deployment and a real in-cluster request pod must become Ready');
} finally {
  try { kubectl(['delete', 'pod', pod, '--ignore-not-found', '--wait=false'], 5000); }
  catch { failed = true; console.log('FAIL request-pod cleanup; restore API access before retrying'); }
}
if (failed) {
  console.log('Inspect kubectl get pods,svc,endpointslices -n practice. Save the chart repair, apply it with Helm, and retry.');
  process.exitCode = 1;
}