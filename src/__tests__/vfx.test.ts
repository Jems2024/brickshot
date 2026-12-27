import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { CombatVFX, type ShellKind } from '../vfx/CombatVFX.ts';
import { createVfxTextures } from '../vfx/VfxTextures.ts';
import { ALL_WEAPON_IDS } from '../weapons/WeaponBlueprints.ts';
import { getWeaponVfxProfile, WEAPON_STATS } from '../weapons/WeaponStats.ts';

function stepVfx(vfx: CombatVFX, totalSec: number, dt = 1 / 60, camPos?: THREE.Vector3): void {
  const steps = Math.ceil(totalSec / dt);
  for (let i = 0; i < steps; i++) {
    vfx.update(dt, camPos);
  }
}

describe('Paso 3.3 CombatVFX & VfxTextures', () => {
  it('bakes 4 finite DOM-free procedural DataTextures and disposes cleanly', () => {
    const tex = createVfxTextures();
    expect(tex.muzzleStar.image.width).toBe(64);
    expect(tex.muzzleStar.image.height).toBe(64);
    expect(tex.smokePuff.image.width).toBe(64);
    expect(tex.smokePuff.image.height).toBe(64);
    expect(tex.scorchDecal.image.width).toBe(64);
    expect(tex.scorchDecal.image.height).toBe(64);
    expect(tex.tracerStreak.image.width).toBe(64);
    expect(tex.tracerStreak.image.height).toBe(16);

    for (const t of [tex.muzzleStar, tex.smokePuff, tex.scorchDecal, tex.tracerStreak]) {
      const data = t.image.data as Uint8Array;
      expect(data.length).toBe(t.image.width * t.image.height * 4);
      let nonZeroAlpha = 0;
      for (let i = 3; i < data.length; i += 4) {
        expect(Number.isFinite(data[i])).toBe(true);
        if (data[i] > 10) nonZeroAlpha++;
      }
      expect(nonZeroAlpha).toBeGreaterThan(20);
    }

    expect(() => tex.dispose()).not.toThrow();
  });

  it('activates layered muzzle flash + light and decays light back to exact 0', () => {
    const vfx = new CombatVFX();
    const pos = new THREE.Vector3(0, 1.5, -1);
    const fwd = new THREE.Vector3(0, 0, -1);

    vfx.setQuality('high');
    expect(vfx.getMuzzleLightIntensity()).toBe(0);
    vfx.flashMuzzle(pos, 0xe59c46, fwd, 'heavy', true);
    expect(vfx.getMuzzleLightIntensity()).toBeGreaterThan(0);
    expect(vfx.getActiveCounts().flashes).toBe(1);
    expect(vfx.getActiveCounts().smoke).toBe(1);

    stepVfx(vfx, 0.12);
    expect(vfx.getMuzzleLightIntensity()).toBe(0);
    expect(vfx.getActiveCounts().flashes).toBe(0);

    // Low quality (mobile) suppresses dynamic muzzle PointLight and barrel smoke.
    vfx.setQuality('low');
    vfx.flashMuzzle(pos, 0xe59c46, fwd, 'standard', true);
    expect(vfx.getMuzzleLightIntensity()).toBe(0);
    expect(vfx.getActiveCounts().flashes).toBe(1);
    vfx.clear();
    expect(vfx.getActiveCounts().smoke).toBe(0);
    vfx.dispose();
  });

  it('advances kinetic traveling tracers smoothly and deactivates cleanly', () => {
    const vfx = new CombatVFX();
    const start = new THREE.Vector3(0, 1.6, 0);
    const end = new THREE.Vector3(0, 1.6, -42);

    vfx.spawnTracer(start, end, 0x62aac0, 0.085, 5.8);
    expect(vfx.getActiveCounts().tracers).toBe(1);

    const tracerMesh = vfx.root.children.find(
      (obj) => obj instanceof THREE.Mesh && obj.visible,
    ) as THREE.Mesh;
    expect(tracerMesh).toBeDefined();
    const z0 = tracerMesh.position.z;
    expect(Number.isFinite(z0)).toBe(true);

    vfx.update(0.02);
    expect(tracerMesh.position.z).toBeLessThan(z0);
    expect(Number.isFinite(tracerMesh.position.z)).toBe(true);

    stepVfx(vfx, 0.5);
    expect(vfx.getActiveCounts().tracers).toBe(0);
    vfx.dispose();
  });

  it('ejects, bounces, settles, and expires all 4 shell casing kinds via InstancedMesh', () => {
    const vfx = new CombatVFX();
    const kinds: ShellKind[] = ['pistol', 'rifle', 'heavy', 'shotgun'];
    const origin = new THREE.Vector3(0.2, 1.4, -0.3);
    const right = new THREE.Vector3(1, 0, 0);
    const up = new THREE.Vector3(0, 1, 0);
    const fwd = new THREE.Vector3(0, 0, -1);

    for (const k of kinds) {
      vfx.spawnShellCasing(origin, right, up, fwd, k);
    }
    expect(vfx.getActiveCounts().shells).toBe(4);

    // Step through arc & floor bounce (should remain active and finite).
    stepVfx(vfx, 1.1);
    expect(vfx.getActiveCounts().shells).toBe(4);

    const inst = vfx.root.children.find((obj) => obj instanceof THREE.InstancedMesh) as THREE.InstancedMesh;
    expect(inst).toBeDefined();
    const mat = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    for (let i = 0; i < 4; i++) {
      inst.getMatrixAt(i, mat);
      pos.setFromMatrixPosition(mat);
      expect(Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z)).toBe(true);
      expect(pos.y).toBeGreaterThanOrEqual(0.017);
    }

    // Expire cleanly after lifetime (2.5s).
    stepVfx(vfx, 1.8);
    expect(vfx.getActiveCounts().shells).toBe(0);
    vfx.dispose();
  });

  it('spawns decals only on concrete walls and orients directional sparks/puffs with zero NaNs', () => {
    const vfx = new CombatVFX();
    const camPos = new THREE.Vector3(0, 1.6, 4);
    const pos = new THREE.Vector3(0, 1.2, 0);
    const normal = new THREE.Vector3(0, 0, 1);

    vfx.spawnSurfaceImpact(pos, normal, 'concrete', undefined, false);
    expect(vfx.getActiveCounts().decals).toBe(1);
    expect(vfx.getActiveCounts().smoke).toBe(2);
    expect(vfx.getActiveCounts().sparks).toBeGreaterThanOrEqual(5);

    vfx.spawnSurfaceImpact(pos, normal, 'brick', 0xd99a52, false);
    expect(vfx.getActiveCounts().decals).toBe(1); // decals never attach to destructible bricks
    expect(vfx.getActiveCounts().smoke).toBe(4);

    vfx.spawnSurfaceImpact(pos, normal, 'armor', undefined, false);
    expect(vfx.getActiveCounts().decals).toBe(1);

    vfx.spawnSurfaceImpact(pos, normal, 'headshot', undefined, true);
    expect(vfx.getActiveCounts().decals).toBe(1);

    stepVfx(vfx, 0.25, 1 / 60, camPos);
    vfx.root.traverse((obj) => {
      expect(Number.isFinite(obj.position.x)).toBe(true);
      expect(Number.isFinite(obj.position.y)).toBe(true);
      expect(Number.isFinite(obj.position.z)).toBe(true);
      expect(Number.isFinite(obj.rotation.x)).toBe(true);
      expect(Number.isFinite(obj.rotation.y)).toBe(true);
      expect(Number.isFinite(obj.rotation.z)).toBe(true);
    });

    vfx.clear();
    expect(vfx.getActiveCounts()).toEqual({
      tracers: 0,
      flashes: 0,
      sparks: 0,
      decals: 0,
      smoke: 0,
      shells: 0,
    });
    vfx.dispose();
  });

  it('keeps all 10 weapon tracer colors free of magenta/pink and provides valid VFX profiles', () => {
    for (const id of ALL_WEAPON_IDS) {
      const hex = WEAPON_STATS[id].tracerColor;
      const r = ((hex >> 16) & 0xff) / 255;
      const g = ((hex >> 8) & 0xff) / 255;
      const b = (hex & 0xff) / 255;
      const isMagentaPink = r > 0.85 && b > 0.55 && g < 0.45;
      expect(isMagentaPink, `${id} tracerColor 0x${hex.toString(16)} should not be magenta/pink`).toBe(false);

      const profile = getWeaponVfxProfile(id);
      expect(['pistol', 'rifle', 'heavy', 'shotgun']).toContain(profile.shellKind);
      expect(['compact', 'standard', 'heavy']).toContain(profile.flashSize);
      expect(profile.streakLen).toBeGreaterThan(1.0);
    }
  });
});
