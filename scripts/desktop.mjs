import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn, spawnSync} from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const desktop = path.join(root, 'apps/desktop');
const tools = path.join(root, '.tools');
const cli = path.join(tools, process.platform === 'win32' ? 'wails3.exe' : 'wails3');
const executable = path.join(desktop, 'build', process.platform === 'win32' ? 'Incident Lab.exe' : 'incident-lab');
const npmCLI = process.env.npm_execpath || path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
const action = process.argv[2] || 'build';

function run(command, args, cwd = root, env = process.env) {
  const result = spawnSync(command, args, {cwd, env, stdio: 'inherit', windowsHide: true});
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${path.basename(command)} ${args.join(' ')} failed (${result.status ?? result.signal}).`);
}

async function build() {
  if (process.platform !== 'win32') throw new Error('This desktop milestone currently targets Windows.');
  run(process.execPath, ['--import', 'tsx', 'scripts/package-desktop-catalog.mjs']);
  run(process.execPath, ['scripts/package-source.mjs', '--desktop']);
  await fs.mkdir(path.join(desktop, 'frontend/dist'), {recursive: true});
  await fs.writeFile(path.join(desktop, 'frontend/dist/.embed-placeholder'), 'Binding generation bootstrap.\n');
  const version = spawnSync(cli, ['version'], {encoding: 'utf8', windowsHide: true});
  if (version.status !== 0 || (version.stdout + version.stderr).trim() !== 'v3.0.0') {
    await fs.mkdir(tools, {recursive: true});
    run('go', ['install', 'github.com/wailsapp/wails/v3/cmd/wails3@v3.0.0'], root, {...process.env, GOBIN: tools});
  }
  run(cli, ['generate', 'bindings', '-ts', '-i'], desktop);
  run(cli, ['generate', 'syso', '-arch', 'amd64', '-icon', 'assets/icon.ico', '-manifest', 'assets/windows.manifest', '-info', 'assets/info.json', '-out', 'rsrc_windows_amd64.syso'], desktop);
  run(process.execPath, [npmCLI, 'run', 'frontend:build', '-w', '@incident-lab/desktop']);
  await fs.mkdir(path.dirname(executable), {recursive: true});
  const buildNumber = process.env.DESKTOP_BUILD_NUMBER ?? '0';
  if (!/^\d+$/.test(buildNumber) || !Number.isSafeInteger(Number(buildNumber))) throw new Error('Invalid desktop build number.');
  run('go', ['build', '-trimpath', '-ldflags=-s -w -H windowsgui -X incidentlab/desktop/internal/update.Build=' + buildNumber, '-o', executable, '.'], desktop);
  console.log(`Desktop executable: ${executable}`);
}

try {
  if (action === 'build') await build();
  else if (action === 'test') {
    run(process.execPath, ['--import', 'tsx', 'scripts/package-desktop-catalog.mjs', '--check']);
    run('go', ['test', './internal/...'], desktop);
  } else if (action === 'start') {
    await fs.access(executable).catch(() => { throw new Error('Build the desktop app first with npm run desktop:build.'); });
    const child = spawn(executable, [], {cwd: path.dirname(executable), detached: true, windowsHide: true, stdio: 'ignore'});
    child.on('error', error => { console.error(error.message); process.exitCode = 1; });
    child.unref();
    console.log('Opened Incident Lab desktop.');
  } else throw new Error('Use desktop.mjs build, start, or test.');
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
