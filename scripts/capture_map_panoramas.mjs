import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const outDir = path.join(projectRoot, 'public', 'assets', 'previews');
const vitePort = 5199;
const debugPort = 9229;

const BROWSER_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForHttp(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      // retry
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function killProc(proc) {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === 'win32' && proc.pid) {
      spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    // ignore
  }
}

async function cdpEvaluate(ws, expression, idCounter) {
  const id = idCounter.next++;
  return new Promise((resolve, reject) => {
    const onMessage = (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.id !== id) return;
      ws.off('message', onMessage);
      if (msg.error) {
        reject(new Error(JSON.stringify(msg.error)));
      } else if (msg.result?.exceptionDetails) {
        reject(new Error(JSON.stringify(msg.result.exceptionDetails)));
      } else {
        resolve(msg.result?.result?.value);
      }
    };
    ws.on('message', onMessage);
    ws.send(
      JSON.stringify({
        id,
        method: 'Runtime.evaluate',
        params: { expression, returnByValue: true, awaitPromise: true },
      }),
    );
  });
}

async function main() {
  const browserExe = BROWSER_CANDIDATES.find((p) => fs.existsSync(p));
  if (!browserExe) {
    throw new Error('No local Chrome or Edge binary found.');
  }

  fs.mkdirSync(outDir, { recursive: true });
  const tempProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'brickshot-pano-'));

  const viteBin = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  const viteProc = spawn(process.execPath, [viteBin, '--port', String(vitePort), '--strictPort', '--host', '127.0.0.1'], {
    cwd: projectRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let browserProc = null;
  let ws = null;

  try {
    const pageUrl = `http://127.0.0.1:${vitePort}/scripts/capture-panoramas.html`;
    await waitForHttp(pageUrl, 25000);
    console.log('Vite ready:', pageUrl);

    browserProc = spawn(
      browserExe,
      [
        '--headless=new',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-gpu-sandbox',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        `--remote-debugging-port=${debugPort}`,
        `--user-data-dir=${tempProfile}`,
        '--window-size=1024,1024',
        pageUrl,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );

    const targetsRes = await waitForHttp(`http://127.0.0.1:${debugPort}/json/list`, 20000);
    const targets = await targetsRes.json();
    const pageTarget = targets.find((t) => t.type === 'page' && t.url.includes('capture-panoramas.html'))
      ?? targets.find((t) => t.type === 'page');
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error(`Could not find CDP page target: ${JSON.stringify(targets)}`);
    }

    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });

    const idCounter = { next: 1 };
    const deadline = Date.now() + 180000;
    let lastStatus = '';
    while (Date.now() < deadline) {
      const done = await cdpEvaluate(ws, 'Boolean(window.__PANO_DONE__)', idCounter);
      const status = await cdpEvaluate(ws, 'window.__PANO_STATUS__ || ""', idCounter);
      if (status && status !== lastStatus) {
        lastStatus = status;
        console.log('Capture status:', status);
      }
      if (done) break;
      await sleep(500);
    }

    const err = await cdpEvaluate(ws, 'window.__PANO_ERROR__ || null', idCounter);
    if (err) {
      throw new Error(`Browser capture error: ${err}`);
    }
    const mapIds = ['neonBlocks', 'cargoShip', 'brickHouse'];
    for (const id of mapIds) {
      const dataUrl = await cdpEvaluate(
        ws,
        `(window.__PANO_RESULTS__ && window.__PANO_RESULTS__[${JSON.stringify(id)}]) || null`,
        idCounter,
      );
      if (!dataUrl || !dataUrl.startsWith('data:image/webp;base64,')) {
        throw new Error(`Missing WebP output for map ${id}`);
      }
      const b64 = dataUrl.slice('data:image/webp;base64,'.length);
      const buf = Buffer.from(b64, 'base64');
      const outFile = path.join(outDir, `${id}_360.webp`);
      fs.writeFileSync(outFile, buf);
      console.log(`Wrote ${outFile} (${(buf.length / 1024).toFixed(1)} KB)`);
    }
  } finally {
    try { ws?.close(); } catch { /* ignore */ }
    killProc(browserProc);
    killProc(viteProc);
    await sleep(400);
    try { fs.rmSync(tempProfile, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
