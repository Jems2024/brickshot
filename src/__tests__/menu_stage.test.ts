import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import { BrickGeometryFactory } from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { MenuStage3D } from '../ui/MenuStage3D.ts';
import {
  DEFAULT_USER_SETTINGS,
  loadUserSettings,
  resetUserSettings,
  saveUserSettings,
} from '../ui/SettingsStore.ts';
import { ALL_WEAPON_IDS } from '../weapons/WeaponBlueprints.ts';

describe('4-Page Cyberpunk Menu Stage 3D & SettingsStore', () => {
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

      saveUserSettings({
        ...def,
        fov: 96,
        team: 'red',
        bloomEnabled: false,
        floorReflections: false,
        invertY: true,
        nickname: 'SNIPER_PRO',
      });

      const reloaded = loadUserSettings();
      expect(reloaded.fov).toBe(96);
      expect(reloaded.team).toBe('red');
      expect(reloaded.bloomEnabled).toBe(false);
      expect(reloaded.floorReflections).toBe(false);
      expect(reloaded.invertY).toBe(true);
      expect(reloaded.nickname).toBe('SNIPER_PRO');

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

  it('builds MenuStage3D with all 10 360-degree weapon previews and team soldiers without DOM', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const stage = new MenuStage3D(builder, geom, palette);
    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 500);

    // Every one of the 10 weapons must have a preview pivot in Arsenal stage.
    for (const id of ALL_WEAPON_IDS) {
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

    // Team turntable drag rotation.
    stage.setPage('team');
    stage.setSelectedTeam('red');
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

    stage.dispose();
    palette.dispose();
    geom.dispose();
  });
});
