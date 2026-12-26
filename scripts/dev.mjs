import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const serverProc = spawn(npmCmd, ['run', 'dev:server'], {
  stdio: 'inherit',
  shell: isWin,
  env: { ...process.env, PORT: process.env.PORT ?? '8080' },
});

const clientProc = spawn(npmCmd, ['run', 'dev:client'], {
  stdio: 'inherit',
  shell: isWin,
  env: { ...process.env },
});

function shutdown(code = 0) {
  if (!serverProc.killed) serverProc.kill();
  if (!clientProc.killed) clientProc.kill();
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
serverProc.on('exit', (code) => {
  if (code && code !== 0) shutdown(code);
});
clientProc.on('exit', (code) => {
  if (code && code !== 0) shutdown(code);
});
