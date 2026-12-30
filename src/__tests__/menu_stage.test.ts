import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { getTargetPixelRatio } from '../core/RendererFactory.ts';
import { MenuStage3D, TEAM_SWAP_DURATION_SEC } from '../ui/MenuStage3D.ts';
import {
  DEFAULT_USER_SETTINGS,
  loadUserSettings,
  resetUserSettings,
  saveUserSettings,
} from '../ui/SettingsStore.ts';
import { ALL_WEAPON_IDS } from '../weapons/WeaponBlueprints.ts';

describe('4-Page Cyberpunk Menu Stage 3D, SettingsStore & Mobile Optimization', () => {
  it('saves, loads and resets UserSettings cleanly with safe defaults', () => {
    const store = new Map<string, string>();
    const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
      },
    });

    try {
      const def = loadUserSettings();
      expect(def.graphicsQuality).toBe(DEFAULT_USER_SETTINGS.graphicsQuality);
      expect(def.fov).toBe(DEFAULT_USER_SETTINGS.fov);
      expect(def.qualityUserSelected).toBe(false);

      saveUserSettings({
        ...def,
        fov: 96,
        team: 'red',
        bloomEnabled: false,
        floorReflections: false,
        invertY: true,
        nickname: 'SNIPER_PRO',
        qualityUserSelected: true,
      });

      const reloaded = loadUserSettings();
      expect(reloaded.fov).toBe(96);
      expect(reloaded.team).toBe('red');
      expect(reloaded.bloomEnabled).toBe(false);
      expect(reloaded.floorReflections).toBe(false);
      expect(reloaded.invertY).toBe(true);
      expect(reloaded.nickname).toBe('SNIPER_PRO');
      expect(reloaded.qualityUserSelected).toBe(true);

      const reset = resetUserSettings();
      expect(reset.fov).toBe(DEFAULT_USER_SETTINGS.fov);
      expect(reset.bloomEnabled).toBe(true);
      expect(loadUserSettings().team).toBe(DEFAULT_USER_SETTINGS.team);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevStorage,
      });
    }
  });

  it('auto-rescues mobile devices stuck on legacy ultra default and caps mobile DPR to 1.0', () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
    const store = new Map<string, string>();

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        devicePixelRatio: 3,
        innerWidth: 390,
        innerHeight: 844,
        ontouchstart: null,
        matchMedia: () => ({ matches: true }),
      },
    });
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
      },
    });

    try {
      // Mobile low quality caps retina DPR 3x down to 1.0x for locked 60 FPS!
      expect(getTargetPixelRatio(true, 'low')).toBe(1.0);
      expect(getTargetPixelRatio(true, 'high')).toBe(1.25);

      // Simulate old saved ultra config without explicit user choice.
      store.set(
        'brickshot_settings_v2',
        JSON.stringify({
          graphicsQuality: 'ultra',
          bloomEnabled: true,
          floorReflections: true,
        }),
      );
      const rescued = loadUserSettings();
      expect(rescued.graphicsQuality).toBe('low');
      expect(rescued.bloomEnabled).toBe(false);
      expect(rescued.floorReflections).toBe(false);

      // Explicit user choice is respected.
      store.set(
        'brickshot_settings_v2',
        JSON.stringify({
          graphicsQuality: 'high',
          qualityUserSelected: true,
          bloomEnabled: true,
          floorReflections: false,
        }),
      );
      const chosen = loadUserSettings();
      expect(chosen.graphicsQuality).toBe('high');
      expect(chosen.bloomEnabled).toBe(true);
    } finally {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWindow });
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prevStorage });
    }
  });

  it('lazy-builds Arsenal 3D weapon previews and supports lightweight mobile stage mode', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const stage = new MenuStage3D(builder, geom, palette, true);
    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 500);

    // Only the initial preview weapon is built eagerly at startup (fast mobile init!).
    expect(stage.root.getObjectByName('arsenal_preview_brick8Rail')).toBeDefined();
    expect(stage.root.getObjectByName('arsenal_preview_block50Cal')).toBeUndefined();

    // Selecting each weapon lazily constructs its 3D preview model.
    stage.setPage('arsenal');
    for (const id of ALL_WEAPON_IDS) {
      stage.setPreviewWeapon(id);
      expect(stage.root.getObjectByName(`arsenal_preview_${id}`)).toBeDefined();
    }

    // Cycle through all 4 pages with finite camera transforms.
    for (const page of ['play', 'team', 'arsenal', 'settings'] as const) {
      stage.setPage(page);
      expect(stage.getPage()).toBe(page);
      stage.snapCamera(cam);
      stage.update(0.016, cam);
      expect(Number.isFinite(cam.position.x)).toBe(true);
      expect(Number.isFinite(cam.position.y)).toBe(true);
      expect(Number.isFinite(cam.position.z)).toBe(true);
    }

    // Team spotlight hero center & 0.7s arc swap verification.
    stage.setPage('team');
    stage.setSelectedTeam('blue', false);
    stage.update(0.016, cam);
    const blueState = stage.getTeamShowcaseState();
    expect(TEAM_SWAP_DURATION_SEC).toBeCloseTo(0.7, 4);
    expect(blueState.selectedTeam).toBe('blue');
    expect(blueState.heroPos.x).toBeCloseTo(0, 2);
    expect(blueState.backPos.z).toBeLessThan(-1.0);
    expect(blueState.heroScale).toBeGreaterThan(blueState.backScale);
    expect(blueState.heroDim).toBeCloseTo(0, 2);
    expect(blueState.backDim).toBeGreaterThan(0.6);
    expect(blueState.spotBeamHex).toBe(0xffd24a);

    // Trigger animated 0.7s swap to Red soldier
    stage.setSelectedTeam('red', true);
    stage.update(0.02, cam);
    const midStart = stage.getTeamShowcaseState();
    expect(midStart.selectedTeam).toBe('red');
    expect(midStart.swapProgress).toBeGreaterThan(0);
    expect(midStart.swapProgress).toBeLessThan(1);

    // Advance past 0.7s (max clamp dt = 0.05 -> 16 steps = 0.8s)
    for (let i = 0; i < 16; i++) stage.update(0.05, cam);
    const redDone = stage.getTeamShowcaseState();
    expect(redDone.swapProgress).toBe(1);
    expect(redDone.heroPos.x).toBeCloseTo(0, 2);
    expect(redDone.heroDim).toBeCloseTo(0, 2);
    expect(redDone.backDim).toBeGreaterThan(0.6);
    expect(redDone.spotBeamHex).toBe(0xffd24a);

    // Equipped primary weapon displays on the selected team hero and transfers on swap.
    stage.setPrimaryWeapon('boltAwp');
    stage.update(0.016, cam);
    const armedRed = stage.getTeamShowcaseState();
    expect(armedRed.heroWeaponId).toBe('boltAwp');
    expect(armedRed.heroWeaponVisible).toBe(true);
    expect(armedRed.backWeaponVisible).toBe(false);

    stage.setSelectedTeam('blue', false);
    stage.update(0.016, cam);
    const armedBlue = stage.getTeamShowcaseState();
    expect(armedBlue.selectedTeam).toBe('blue');
    expect(armedBlue.heroWeaponId).toBe('boltAwp');
    expect(armedBlue.heroWeaponVisible).toBe(true);
    expect(armedBlue.backWeaponVisible).toBe(false);

    const yaw0 = stage.getTeamRotation();
    stage.drag(50, 0);
    expect(stage.getTeamRotation()).toBeGreaterThan(yaw0);
    stage.rotateTeam(-0.4);
    expect(Number.isFinite(stage.getTeamRotation())).toBe(true);

    // Arsenal 360° drag & wheel zoom clamping.
    stage.setPage('arsenal');
    stage.setPreviewWeapon('block50Cal');
    expect(stage.getPreviewWeapon()).toBe('block50Cal');
    const rot0 = stage.getWeaponRotation();
    stage.drag(40, 20);
    const rot1 = stage.getWeaponRotation();
    expect(rot1.yaw).toBeGreaterThan(rot0.yaw);
    expect(rot1.pitch).toBeGreaterThan(rot0.pitch);

    stage.zoomWeapon(-2000);
    expect(stage.getWeaponRotation().zoom).toBeLessThanOrEqual(1.45);
    stage.zoomWeapon(2000);
    expect(stage.getWeaponRotation().zoom).toBeGreaterThanOrEqual(0.72);

    // Arsenal 360° preview preserves relative weapon class sizes (snipers >> pistols).
    const measurePreviewZ = (id: 'snap9' | 'block50Cal'): number => {
      stage.setPreviewWeapon(id);
      const grp = stage.root.getObjectByName(`arsenal_preview_${id}`)!;
      grp.updateMatrixWorld(true);
      const prevVis = grp.visible;
      grp.visible = true;
      const box = new THREE.Box3().setFromObject(grp);
      grp.visible = prevVis;
      return box.getSize(new THREE.Vector3()).z;
    };
    const snapSpan = measurePreviewZ('snap9');
    const fiftySpan = measurePreviewZ('block50Cal');
    expect(fiftySpan / Math.max(0.01, snapSpan)).toBeGreaterThan(2.5);

    stage.dispose();
    palette.dispose();
    geom.dispose();
  });
});
