import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const appUrl = 'http://127.0.0.1:4310';
const composeArgs = ['compose', '--file', 'compose.yaml'];
const logs = 'docker compose --profile app logs --tail 100 app postgres redis';
const createAccount = ['node', 'apps/api/dist/create-account.js'];
const runtimes = [
  ['incident-lab-runtime:local'],
  ['incident-lab-go:local', 'runtime/Go.Dockerfile'],
  ['incident-lab-python:local', 'runtime/Python.Dockerfile'],
  ['incident-lab-controller:local', 'runtime/controller.Dockerfile'],
];
const usage = `Usage:
  node scripts/lab.mjs                 Build and start Incident Lab
  node scripts/lab.mjs --all-runtimes  Also build missing Go, Python and Kubernetes runtime images
  node scripts/lab.mjs --desktop       Full runtimes with internal-only database and Redis ports
  node scripts/lab.mjs stop            Stop the Compose services without removing data
  node scripts/lab.mjs --help          Show this help

Requires Node.js 22+, a running local Docker Engine in Linux-container mode,
and the Docker Compose plugin. No npm install is needed on the host.
Open ${appUrl} after startup. If there are no learners, the launcher prints
credentials for learner@example.com once. It never claims legacy attempts.

From the repo root, create another account with:
  docker compose --profile app exec app ${createAccount.join(' ')} you@example.com
View service logs with:
  ${logs}`;

function docker(args, failure, { capture = false, env = process.env } = {}) {
  const result = spawnSync('docker', args, {
    cwd: root,
    env,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : ['ignore', 'inherit', 'inherit'],
    timeout: capture ? 15_000 : undefined,
  });
  if (result.error?.code === 'ENOENT') {
    throw new Error('Docker was not found on PATH. Install Docker Desktop or Docker Engine with the Compose plugin.');
  }
  if (result.error || result.status !== 0) {
    const detail = result.stderr?.trim() || result.error?.message || (result.signal ? `Docker stopped with ${result.signal}.` : '');
    throw new Error(detail ? `${failure}\n${detail}` : failure);
  }
  return result.stdout?.trim() ?? '';
}

function localDocker() {
  // Inspecting the active context reads CLI metadata without contacting its daemon.
  const endpoint = docker(['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'],
    'Could not resolve the active Docker context. Check DOCKER_CONTEXT and DOCKER_HOST.', { capture: true });
  if (!endpoint.startsWith('unix:///') && !/^npipe:\/\/\/\/\.\/pipe\/[^\\/]+$/i.test(endpoint)) {
    throw new Error('Incident Lab requires a local Docker socket or named pipe. Select a local Docker context and clear any remote DOCKER_CONTEXT or DOCKER_HOST override.');
  }
  // Pin the inspected endpoint for the daemon and its built-in builder, including Compose subprocesses.
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (['DOCKER_CONTEXT', 'DOCKER_HOST', 'BUILDX_BUILDER'].includes(name.toUpperCase())) delete env[name];
  }
  env.DOCKER_HOST = endpoint;
  return (args, failure, capture = false) => docker(args, failure, { env, capture });
}

async function waitForApp() {
  const deadline = performance.now() + 120_000;
  while (performance.now() < deadline) {
    try {
      const response = await fetch(`${appUrl}/api/session`, {
        redirect: 'manual',
        signal: AbortSignal.timeout(2_000),
      });
      if (response.status === 401) {
        if ((await response.json())?.error === 'Sign in to continue.') return;
      } else {
        await response.body?.cancel();
      }
    } catch {
      // The API may not be listening yet.
    }
    await delay(1_000);
  }
  throw new Error(`Incident Lab did not become ready at ${appUrl} within two minutes. From the repo root, check:\n  ${logs}`);
}

async function main() {
  const args = process.argv.slice(2);
  const option = args[0];
  if (args.length === 1 && (option === '--help' || option === '-h')) {
    console.log(usage);
    return;
  }
  if (args.length > 1 || (option !== undefined && !['stop', '--all-runtimes', '--desktop'].includes(option))) {
    throw new Error('Invalid arguments. Run node scripts/lab.mjs --help for usage.');
  }
  if (Number(process.versions.node.split('.')[0]) < 22) {
    throw new Error(`Node.js 22 or newer is required (found ${process.version}).`);
  }

  if (option === '--desktop') composeArgs.push('--file', 'compose.desktop.yaml');
  composeArgs.push('--profile', 'app');
  const run = localDocker();
  const os = run(['info', '--format', '{{.OSType}}'],
    'Could not reach Docker. Start Docker Desktop or Docker Engine and check permission to use its local socket.', true);
  if (os !== 'linux') throw new Error('Incident Lab requires Linux containers. Switch Docker Desktop to Linux containers and retry.');
  run(['compose', 'version'], 'Docker Compose is unavailable. Install or update the Docker Compose plugin.', true);

  if (option === 'stop') {
    run([...composeArgs, 'stop'], 'Could not stop the Incident Lab Compose services. Check the Docker output above.');
    console.log('Incident Lab Compose services stopped. Accounts, history and volumes were kept. Stop active workspaces from the app before shutting down development services.');
    return;
  }


  for (const [image, file] of option ? runtimes : runtimes.slice(0, 1)) {
    if (run(['image', 'ls', '--quiet', image], `Could not check for ${image}.`, true)) continue;
    console.log(`Building ${image}…`);
    run(['build', '--tag', image, ...(file ? ['--file', file] : []), 'runtime'],
      `Could not build ${image}. Check the Docker build output above and retry.`);
  }

  console.log('Building the Incident Lab app…');
  run([...composeArgs, 'build', '--builder', 'default', 'app'],
    'Could not build the Incident Lab app. Check the Docker build output above and use a current Compose plugin.');
  run([...composeArgs, 'up', '--detach', '--no-build'],
    `Could not start Incident Lab. Check the Docker output above for port conflicts or service errors, or run:\n  ${logs}`);

  console.log('Waiting for the Incident Lab API…');
  await waitForApp();
  run([...composeArgs, 'exec', '-T', '--interactive=false', 'app', ...createAccount, '--first-boot'],
    `Incident Lab is running at ${appUrl}, but account setup failed. Check the output above and retry the launcher.`);
  console.log(`\nOpen ${appUrl}\nStop: node scripts/lab.mjs stop\nHelp: node scripts/lab.mjs --help`);
}

try {
  await main();
} catch (error) {
  console.error(`Incident Lab: ${error.message}`);
  process.exitCode = 1;
}
