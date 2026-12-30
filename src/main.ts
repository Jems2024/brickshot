import './ui/styles.css';
import { installSafariZoomLock } from './core/SafariViewportLock.ts';
import { installLandscapeLock } from './core/ViewportOrientation.ts';
import { GameEngine } from './game/GameEngine.ts';

installLandscapeLock();
installSafariZoomLock();

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;
const menuRoot = document.getElementById('menu-root') as HTMLElement;
const mobileRoot = document.getElementById('mobile-controls-root') as HTMLElement | null;

const engine = new GameEngine(canvas, hudRoot, menuRoot, mobileRoot ?? undefined);
engine.init().catch((err) => {
  console.error('BRICKSHOT init failed:', err);
  document.getElementById('loading-root')?.classList.add('hidden');
  menuRoot.classList.remove('hidden');
  menuRoot.innerHTML = `<div class="menu-backdrop"><div class="menu-card"><h2 style="color:#ff5e0e">Error al iniciar el motor 3D</h2><pre style="white-space:pre-wrap;color:#e2e8f0;font-size:12px">${String(err)}</pre></div></div>`;
});
