import { cp } from 'node:fs/promises';
import { spawn } from 'node:child_process';
await cp('/grader/private', '/workspace', { recursive: true });
const child = spawn('go', ['test', '-count=1', '-timeout=145s', '-race', './...'].filter(x => x !== ''), {
  cwd: '/workspace', stdio: 'inherit', env: { ...process.env, GOTOOLCHAIN: 'local', GOFLAGS: '-mod=mod' }
});
const timer = setTimeout(() => { console.error('FAIL: Go grading exceeded 165 seconds'); child.kill('SIGKILL'); }, 165000);
child.on('error', error => { clearTimeout(timer); console.error(error); process.exit(1); });
child.on('exit', code => { clearTimeout(timer); process.exit(code === 0 ? 0 : 1); });
