import { spawn } from 'node:child_process';

function runWorkspace(workspace) {
  const args = ['run', 'dev', `--workspace=${workspace}`];
  if (process.platform === 'win32') {
    return spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `npm ${args.join(' ')}`], {
      stdio: 'inherit',
    });
  }
  return spawn('npm', args, { stdio: 'inherit' });
}

const processes = [runWorkspace('@guc-schedule/client'), runWorkspace('@guc-schedule/server')];

function stopAll(exitCode = 0) {
  processes.forEach((child) => child.kill());
  process.exit(exitCode);
}

process.on('SIGINT', () => stopAll());
process.on('SIGTERM', () => stopAll());
processes.forEach((child) => child.on('exit', (code) => stopAll(code ?? 1)));
