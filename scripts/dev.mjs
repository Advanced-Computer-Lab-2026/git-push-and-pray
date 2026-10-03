import { spawn } from 'node:child_process';

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const processes = [
  spawn(npmCommand, ['run', 'dev', '--workspace=@guc-schedule/client'], {
    stdio: 'inherit',
  }),
  spawn(npmCommand, ['run', 'dev', '--workspace=@guc-schedule/server'], {
    stdio: 'inherit',
  }),
];

function stopAll(exitCode = 0) {
  processes.forEach((child) => child.kill());
  process.exit(exitCode);
}

process.on('SIGINT', () => stopAll());
process.on('SIGTERM', () => stopAll());
processes.forEach((child) => child.on('exit', (code) => stopAll(code ?? 1)));
