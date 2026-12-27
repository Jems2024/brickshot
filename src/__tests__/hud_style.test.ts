import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const rootDir = resolve(__dirname, '../..');
const css = readFileSync(resolve(rootDir, 'src/ui/styles.css'), 'utf8');
const hudTs = readFileSync(resolve(rootDir, 'src/ui/HudController.ts'), 'utf8');

describe('Paso 3.6 Minimalist Golden Hour HUD & Mobile Layout Integrity', () => {
  it('removes all banned neon cyan, magenta, orange, and lime values from HUD and CSS', () => {
    const banned = [
      '#00f2fe',
      '#e838bf',
      '#ff7300',
      '#84cc16',
      'rgba(0, 242, 254',
      'rgba(88, 28, 77',
    ];
    for (const token of banned) {
      expect(css.toLowerCase(), `styles.css must not contain ${token}`).not.toContain(token);
      expect(hudTs.toLowerCase(), `HudController.ts must not contain ${token}`).not.toContain(token);
    }
  });

  it('defines desaturated Golden Hour tokens and preserves mobile touch-mode & controls selectors', () => {
    expect(css).toContain('#5ca2b4');
    expect(css).toContain('#c89152');
    expect(css).toContain('#ece8e0');

    const requiredMobileSelectors = [
      '#hud-root.touch-mode .hud-bottom-left',
      '#hud-root.touch-mode .hud-bottom-right',
      '#hud-root.touch-mode .w-slot',
      '.mc-auto',
      '.mc-actions',
      '.mc-joy-zone',
      '.mc-look-zone',
    ];
    for (const sel of requiredMobileSelectors) {
      expect(css, `styles.css must preserve ${sel}`).toContain(sel);
    }
  });

  it('preserves all key interactive HUD element IDs in HudController', () => {
    const requiredIds = [
      'hud-pause-btn',
      'hud-slots',
      'hud-reload-wrap',
      'hud-sniper-scope',
      'hud-radar',
      'hud-crosshair',
    ];
    for (const id of requiredIds) {
      expect(hudTs, `HudController.ts must preserve #${id}`).toContain(id);
    }
  });

  it('keeps pause and match-summary modals clickable with pointer-events: auto', () => {
    const scrimMatch = css.match(/\/\* Pause & Summary Modals \*\/[\s\S]*?\.cm-modal-scrim\s*\{([^}]*)\}/);
    expect(scrimMatch, 'styles.css must define .cm-modal-scrim').not.toBeNull();
    expect(scrimMatch![1]).toContain('pointer-events: auto');
  });
});
