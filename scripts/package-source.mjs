import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const desktop = process.argv.includes('--desktop');
const archive = desktop
  ? join(root, 'apps/desktop/assets/workbench.tar.gz')
  : join(root, 'site', 'downloads', 'incident-lab.tar');
const paths = [
  '.dockerignore', '.env.example', 'LICENSE', 'README.md', 'Dockerfile', 'compose.yaml', 'compose.desktop.yaml',
  'package.json', 'package-lock.json', 'scripts/lab.mjs',
  'apps/desktop/package.json', 'apps/api/package.json', 'apps/api/tsconfig.json',
  'apps/web/package.json', 'apps/web/tsconfig.json', 'apps/web/index.html', 'apps/web/vite.config.ts',
  'packages/shared/package.json',
];
const sourceFile = /(?:\.(?:css|go|html|json|md|mjs|mod|py|sum|ts|tsx|txt|yaml|yml)|(?:^|\.)Dockerfile)$/;
const excluded = new Set(['node_modules', 'dist', 'coverage', '__pycache__']);

function collect(folder) {
  for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
    if (entry.name.startsWith('.') || excluded.has(entry.name)) continue;
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) collect(path);
    else if (entry.isFile() && sourceFile.test(entry.name)) paths.push(path);
  }
}

for (const folder of ['apps/api/src', 'apps/web/src', 'packages/shared/src', 'labs', 'runtime', 'infra']) collect(folder);

mkdirSync(dirname(archive), { recursive: true });
const directory = basename(root);
execFileSync('tar', [desktop ? '-czf' : '-cf', archive, '-T', '-'], {
  cwd: desktop ? root : dirname(root), input: paths.sort().map(path => (desktop ? '' : directory + '/') + path + '\n').join(''), stdio: ['pipe', 'inherit', 'inherit'],
});
console.log('Wrote ' + archive);
