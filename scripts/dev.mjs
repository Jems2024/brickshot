import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const tsxCli = resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs');
const viteCli = resolve(process.cwd(), 'node_modules/vite/bin/vite.js');

const serverProc = spawn(process.execPath, [tsxCli, 'watch', 'server/index.ts'], {
  stdio: 'inherit',
  env: { ...process.env, PORT: process.env.PORT ?? '8080' },
});

const clientProc = spawn(process.execPath, [viteCli, '--port', '5173'], {
  stdio: 'inherit',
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
