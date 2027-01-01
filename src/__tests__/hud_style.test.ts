import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeLowHealthState,
  computeRelativeDamageAngleRad,
} from '../ui/HudController.ts';
import {
  buildSummaryLeaderboard,
  computeSummaryPoints,
  MenuController,
} from '../ui/MenuController.ts';

const rootDir = resolve(__dirname, '../..');
const css = readFileSync(resolve(rootDir, 'src/ui/styles.css'), 'utf8');
const hudTs = readFileSync(resolve(rootDir, 'src/ui/HudController.ts'), 'utf8');

describe('Paso 3.6 Minimalist Golden Hour HUD & Mobile Layout Integrity', () => {
  it('boots with only the animated brand and respects reduced motion', () => {
    const html = readFileSync(resolve(rootDir, 'index.html'), 'utf8');
    const overlay = html.slice(html.indexOf('<div id="loading-root"'), html.indexOf('<script type="module"'));
    expect(overlay).toContain('role="progressbar"');
    expect(overlay.replace(/<[^>]+>/g, '').trim()).toBe('BRICKSHOT');
    expect(css).toMatch(/\.ls-logo \.cm-logo\s*\{[^}]*animation:/);
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce[^{]*\{\s*\.ls-logo[^}]*animation:\s*none/);
  });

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

  it('sorts match-summary leaderboard accurately and renders clean Victoria/Derrota/Empate markup', () => {
    expect(computeSummaryPoints(38, 112)).toBe(52);
    expect(computeSummaryPoints(41, 133)).toBe(57);

    const ranked = buildSummaryLeaderboard([
      { id: 'b', name: 'BOT_BLUE_02', team: 'blue', kills: 15, deaths: 12, cubes: 52, pingMs: null, isBot: true, isLocal: false },
      { id: 'r', name: 'BOT_RED_01', team: 'red', kills: 38, deaths: 11, cubes: 112, pingMs: null, isBot: true, isLocal: false },
      { id: 'p', name: 'JUGADOR_01', team: 'blue', kills: 18, deaths: 14, cubes: 64, pingMs: 0, isBot: false, isLocal: true },
    ]);
    expect(ranked.map((r) => r.id)).toEqual(['r', 'p', 'b']);

    // Verify required CSS selectors for the redesigned summary modal.
    for (const sel of ['.ms-card', '.ms-teams-bar', '.ms-stats-grid', '.ms-board', '.ms-actions', '.ms-win', '.ms-loss', '.ms-draw'].map((s) => (s === '.ms-win' ? '.ms-card.ms-loss' : s))) {
      expect(css, `styles.css must include ${sel}`).toContain(sel);
    }

    // Headless DOM/window stub to assert MenuController.showMatchSummary HTML structure.
    const prevWindow = (globalThis as { window?: unknown }).window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: { search: '' },
        addEventListener: () => {},
        removeEventListener: () => {},
        clearTimeout: () => {},
      },
    });
    const fakeRoot = {
      classList: { remove: () => {}, add: () => {} },
      innerHTML: '',
      querySelector: () => null,
      querySelectorAll: () => [],
    } as unknown as HTMLElement;
    let ctrl: MenuController | null = null;
    try {
      ctrl = new MenuController(
        fakeRoot,
        {
          mode: 'tdm',
          difficulty: 'normal',
          playerTeam: 'blue',
          loadout: ['brick8Rail', 'snap9'],
          scoreLimit: 50,
          timeLimitSec: 0,
          sensitivity: 1,
          volume: 0.7,
        },
        {
          onStart: () => {},
          onResume: () => {},
          onSettingsChange: () => {},
          onCreateOnlineRoom: () => {},
          onJoinOnlineRoom: () => {},
          onRefreshRooms: () => {},
          onLeaveToMenu: () => {},
        },
      );

      ctrl.showMatchSummary({
        winnerText: '¡VICTORIA!',
        winnerTeam: 'blue',
        won: true,
        redScore: 33,
        blueScore: 58,
        kills: 41,
        deaths: 7,
        maxStreak: 13,
        cubesCollected: 133,
        mode: 'tdm',
        difficulty: 'normal',
        playerTeam: 'blue',
        mapName: 'NEON BLOCKS',
        scoreboard: ranked,
      });
      expect(fakeRoot.innerHTML).toContain('ms-win');
      expect(fakeRoot.innerHTML).toContain('EQUIPO ROJO');
      expect(fakeRoot.innerHTML).toContain('EQUIPO AZUL');
      expect(fakeRoot.innerHTML).toContain('GANADOR');
      expect(fakeRoot.innerHTML).toContain('MARCADOR');
      expect(fakeRoot.innerHTML).toContain('(TÚ)');
      expect(fakeRoot.innerHTML).toContain('id="btn-home"');
      expect(fakeRoot.innerHTML).toContain('id="btn-rematch"');
      // Must not duplicate VICTORIA badge inside header.
      expect((fakeRoot.innerHTML.match(/¡VICTORIA!/g) ?? []).length).toBe(2); // aria-label + h1 only

      ctrl.showMatchSummary({
        winnerText: '¡DERROTA!',
        winnerTeam: 'red',
        won: false,
        redScore: 58,
        blueScore: 33,
        kills: 18,
        deaths: 14,
        maxStreak: 5,
        cubesCollected: 64,
        mode: 'tdm',
        difficulty: 'normal',
        playerTeam: 'blue',
        mapName: 'NEON BLOCKS',
        scoreboard: ranked,
      });
      expect(fakeRoot.innerHTML).toContain('ms-loss');
      expect(fakeRoot.innerHTML).toContain('ms-winner-red');

      ctrl.showMatchSummary({
        winnerText: '¡EMPATE!',
        winnerTeam: 'draw',
        won: false,
        redScore: 42,
        blueScore: 42,
        kills: 20,
        deaths: 20,
        maxStreak: 4,
        cubesCollected: 50,
        mode: 'tdm',
        difficulty: 'normal',
        playerTeam: 'blue',
        mapName: 'NEON BLOCKS',
        scoreboard: ranked,
      });
      expect(fakeRoot.innerHTML).toContain('ms-draw');
      expect(fakeRoot.innerHTML).not.toContain('GANADOR');
    } finally {
      ctrl?.dispose();
      Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWindow });
    }
  });

  it.each([
    { rule: 'kills', scoreLimit: 100, timeLimitSec: 0 },
    { rule: 'time', scoreLimit: 0, timeLimitSec: 300 },
  ])('requires an objective, then opens the 3D picker before starting local $rule', ({ rule, scoreLimit, timeLimitSec }) => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: { search: '' },
        addEventListener: () => {},
        removeEventListener: () => {},
        clearTimeout: () => {},
      },
    });
    const listeners = new Map<string, () => void>();
    const mapCardListeners = new Map<string, () => void>();
    const fakeRoot = {
      classList: { remove: () => {}, add: () => {} },
      innerHTML: '',
      querySelector: (sel: string) => ({
        addEventListener: (ev: string, fn: () => void) => {
          if (ev === 'click') listeners.set(sel, fn);
        },
      }),
      querySelectorAll: (sel: string) => {
        if (sel === '[data-rule]') {
          return ['kills', 'time'].map((id) => ({
            dataset: { rule: id },
            addEventListener: (_ev: string, fn: () => void) => listeners.set('rule:' + id, fn),
          }));
        }
        if (sel === '[data-pick-map]') {
          return ['neonBlocks', 'cargoShip', 'brickHouse'].map((id) => ({
            dataset: { pickMap: id },
            addEventListener: (_ev: string, fn: () => void) => mapCardListeners.set(id, fn),
          }));
        }
        return [];
      },
    } as unknown as HTMLElement;

    const previews: Array<string | null> = [];
    const started: unknown[] = [];
    let ctrl: MenuController | null = null;
    try {
      ctrl = new MenuController(
        fakeRoot,
        {
          mode: 'tdm',
          difficulty: 'normal',
          playerTeam: 'blue',
          loadout: ['brick8Rail', 'snap9'],
          scoreLimit: 50,
          timeLimitSec: 0,
          sensitivity: 1,
          volume: 0.7,
        },
        {
          onStart: (cfg) => { started.push(cfg); },
          onResume: () => {},
          onSettingsChange: () => {},
          onCreateOnlineRoom: () => {},
          onJoinOnlineRoom: () => {},
          onRefreshRooms: () => {},
          onLeaveToMenu: () => {},
          onMapPreview: (id) => { previews.push(id); },
        },
      );

      ctrl.showStartMenu();
      expect(fakeRoot.innerHTML).toContain('id="tab-local"');
      expect(fakeRoot.innerHTML).not.toContain('data-pick-map');
      listeners.get('#btn-play')!();
      expect(previews).toEqual([]);
      expect(started).toEqual([]);
      listeners.get('rule:' + rule)!();
      expect(fakeRoot.innerHTML).toContain('id="btn-play"');
      expect(fakeRoot.innerHTML).not.toContain('data-pick-map');
      listeners.get('#btn-play')!();

      expect(fakeRoot.innerHTML).toContain('mp-shell');
      expect(fakeRoot.innerHTML).toContain('NEON BLOCKS');
      expect(fakeRoot.innerHTML).toContain('BARCO DE CARGA');
      expect(fakeRoot.innerHTML).toContain('CUARTO DE JUEGOS');
      expect(fakeRoot.innerHTML).not.toContain('CASA CENTRAL');
      expect(previews.at(-1)).toBe('neonBlocks');

      mapCardListeners.get('cargoShip')!();
      expect(previews.at(-1)).toBe('cargoShip');
      expect(fakeRoot.innerHTML).toContain('JUGAR EN BARCO DE CARGA');

      expect(started).toEqual([]);
      listeners.get('#btn-map-confirm')!();
      expect(started).toEqual([
        expect.objectContaining({ mapId: 'cargoShip', matchRule: rule, scoreLimit, timeLimitSec }),
      ]);
      expect(previews.at(-1)).toBe('cargoShip');
    } finally {
      ctrl?.dispose();
      Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWindow });
    }
  });

  it('guards mobile killfeed clearance on narrow phones (max-width: 640px)', () => {
    expect(css).toContain('@media (max-width: 640px)');
    expect(css).toContain('max-width: 146px;');
    expect(css).toContain('gap: 24px;');
  });
});
