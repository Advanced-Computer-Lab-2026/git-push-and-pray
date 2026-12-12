import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Starts the client (Vite) and the API with Node directly. Going through npm.cmd / vite.cmd made
// Windows ask "Terminate batch job (Y/N)?" once per batch file on Ctrl+C; plain node processes
// just stop.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const viteBin = [join(root, 'client/node_modules/vite/bin/vite.js'), join(root, 'node_modules/vite/bin/vite.js')]
  .find((file) => existsSync(file));
if (!viteBin) {
  console.error('Vite is not installed. Run "npm install" in the project folder first.');
  process.exit(1);
}

const run = (args, cwd) => spawn(process.execPath, args, { cwd: join(root, cwd), stdio: 'inherit' });
const processes = [
  run([viteBin], 'client'),
  run(['--watch', 'src/server.js'], 'server'),
];

let stopping = false;
function stopAll(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  processes.forEach((child) => {
    if (child.exitCode !== null || !child.pid) return;
    // On Windows, kill() can leave grandchildren (e.g. the --watch child) holding their ports.
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill();
  });
  process.exit(exitCode);
}

process.on('SIGINT', () => stopAll());
process.on('SIGTERM', () => stopAll());
processes.forEach((child) => child.on('exit', (code) => stopAll(code ?? 0)));
