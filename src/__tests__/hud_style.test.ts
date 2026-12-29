import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeLowHealthState,
  computeRelativeDamageAngleRad,
} from '../ui/HudController.ts';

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
      'hud-low-hp-overlay',
      'hud-damage-arcs',
      'hud-low-hp-banner',
      'hud-hp-trail',
      'hud-hp-delta',
    ];
    for (const id of requiredIds) {
      expect(hudTs, `HudController.ts must preserve #${id}`).toContain(id);
    }
  });

  it('computes camera-relative directional damage angles accurately', () => {
    const origin = { x: 0, y: 0, z: 0 };
    // Facing -Z (yaw = 0)
    expect(computeRelativeDamageAngleRad(origin, 0, { x: 0, y: 0, z: -10 })).toBeCloseTo(0, 5);
    expect(computeRelativeDamageAngleRad(origin, 0, { x: 10, y: 0, z: 0 })).toBeCloseTo(Math.PI / 2, 5);
    expect(Math.abs(computeRelativeDamageAngleRad(origin, 0, { x: 0, y: 0, z: 10 }))).toBeCloseTo(Math.PI, 5);
    expect(computeRelativeDamageAngleRad(origin, 0, { x: -10, y: 0, z: 0 })).toBeCloseTo(-Math.PI / 2, 5);

    // Rotated yaw = +π/2 (facing -X): attacker at (-10, 0, 0) is straight ahead (0 rad)
    expect(computeRelativeDamageAngleRad(origin, Math.PI / 2, { x: -10, y: 0, z: 0 })).toBeCloseTo(0, 5);
    // Attacker at (0, 0, -10) is to the right (+π/2 rad) when facing -X
    expect(computeRelativeDamageAngleRad(origin, Math.PI / 2, { x: 0, y: 0, z: -10 })).toBeCloseTo(Math.PI / 2, 5);
  });

  it('classifies low-health warning tiers and dead state properly', () => {
    expect(computeLowHealthState(100, 100, true).tier).toBe('normal');
    expect(computeLowHealthState(100, 100, true).showBanner).toBe(false);

    const caution = computeLowHealthState(50, 100, true);
    expect(caution.tier).toBe('caution');
    expect(caution.showBanner).toBe(false);
    expect(caution.tagText).toBe('DAÑADO');

    const warning = computeLowHealthState(30, 100, true);
    expect(warning.tier).toBe('warning');
    expect(warning.showBanner).toBe(true);
    expect(warning.severity).toBeGreaterThan(0);

    const critical = computeLowHealthState(15, 100, true);
    expect(critical.tier).toBe('critical');
    expect(critical.showBanner).toBe(true);
    expect(critical.severity).toBeGreaterThan(0.5);
    expect(critical.criticalLatched).toBe(true);
    expect(critical.redOverlayOpacity).toBe(1.0);

    // Once hit <= 20%, red overlay stays latched while recovering below 95%.
    const recoveringMid = computeLowHealthState(50, 100, true, true);
    expect(recoveringMid.criticalLatched).toBe(true);
    expect(recoveringMid.redOverlayOpacity).toBeGreaterThan(0.4);
    expect(recoveringMid.showBanner).toBe(true);

    // Back to normal (>= 95%) clears the latched red overlay.
    const healed = computeLowHealthState(95, 100, true, true);
    expect(healed.criticalLatched).toBe(false);
    expect(healed.redOverlayOpacity).toBe(0);
    expect(healed.tier).toBe('normal');

    const dead = computeLowHealthState(0, 100, false, true);
    expect(dead.tier).toBe('normal');
    expect(dead.severity).toBe(0);
    expect(dead.showBanner).toBe(false);
    expect(dead.criticalLatched).toBe(false);
    expect(dead.redOverlayOpacity).toBe(0);
  });

  it('keeps pause and match-summary modals clickable with pointer-events: auto', () => {
    const scrimMatch = css.match(/\/\* Pause & Summary Modals \*\/[\s\S]*?\.cm-modal-scrim\s*\{([^}]*)\}/);
    expect(scrimMatch, 'styles.css must define .cm-modal-scrim').not.toBeNull();
    expect(scrimMatch![1]).toContain('pointer-events: auto');
  });
});
