import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { createBrickboxArena } from '../arena/ArenaBlueprint.ts';
import { ArenaBuilder } from '../arena/ArenaBuilder.ts';
import { CitySkylineBuilder } from '../arena/CitySkylineBuilder.ts';
import { GOLDEN_HOUR_SUN_DIR, GoldenHourSky } from '../arena/GoldenHourSky.ts';
import { BrickBuilder } from '../bricks/BrickBuilder.ts';
import {
  BrickGeometryFactory,
  createRoundedBoxGeometry,
} from '../bricks/BrickGeometryFactory.ts';
import { PlasticPalette } from '../bricks/PlasticPalette.ts';
import { resolveDefaultQuality } from '../core/RendererFactory.ts';
import { BlockCharacterMesh } from '../entities/BlockCharacterMesh.ts';
import { WorldCollider } from '../physics/WorldCollider.ts';
import { FirstPersonHands } from '../weapons/FirstPersonHands.ts';
import { ALL_WEAPON_IDS, WEAPON_BLUEPRINTS } from '../weapons/WeaponBlueprints.ts';

describe('Ultra Browser Graphics Upgrade (TSL, HDRI, Rounded Geometry & Quality Tiers)', () => {
  it('resolves default graphics quality cleanly per device and backend', () => {
    expect(resolveDefaultQuality(true, 'WebGPU')).toBe('low');
    expect(resolveDefaultQuality(true, 'WebGL 2')).toBe('low');
    expect(resolveDefaultQuality(false, 'WebGPU')).toBe('ultra');
    expect(resolveDefaultQuality(false, 'WebGL 2')).toBe('high');
  });

  it('builds MeshPhysicalNodeMaterial with TSL bevel/cavity nodes and 512x256 HalfFloat HDRI', () => {
    const palette = new PlasticPalette();
    const env = palette.getEnvironmentTexture();
    expect(env.image.width).toBe(512);
    expect(env.image.height).toBe(256);
    expect(env.type).toBe(THREE.HalfFloatType);

    const orange = palette.get('orange');
    expect(orange.isMeshPhysicalNodeMaterial).toBe(true);
    expect(orange.colorNode).not.toBeNull();
    expect(orange.aoNode).not.toBeNull();

    const neon = palette.get('neonCyan');
    expect(neon.isMeshPhysicalNodeMaterial).toBe(true);
    expect(neon.emissiveIntensity).toBeCloseTo(2.6, 2);

    palette.dispose();
  });

  it('generates rounded box geometry with finite positions and unit-length vertex normals', () => {
    const geom = createRoundedBoxGeometry(0.4, 0.2, 0.3, 0.04, 2);
    const pos = geom.attributes.position;
    const norm = geom.attributes.normal;
    expect(pos.count).toBeGreaterThan(24);
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getX(i))).toBe(true);
      expect(Number.isFinite(pos.getY(i))).toBe(true);
      expect(Number.isFinite(pos.getZ(i))).toBe(true);
      const len = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
      expect(len).toBeCloseTo(1.0, 3);
    }
    geom.dispose();
  });

  it('constructs all 10 weapons, sculpted FirstPersonHands and rounded BlockCharacterMesh cleanly in Node', () => {
    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new BrickBuilder(geom, palette);
    const hands = new FirstPersonHands(palette);

    for (const id of ALL_WEAPON_IDS) {
      const bp = WEAPON_BLUEPRINTS[id];
      const model = builder.buildModel(bp.specs, bp.scale);
      expect(model.brickCount).toBeGreaterThan(0);
      hands.attachToWeapon(bp);
    }

    const trooper = new BlockCharacterMesh('red', 'brick8Rail', builder, palette);
    expect(trooper.root.children.length).toBeGreaterThan(10);

    trooper.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('generates Golden Hour HDRI with finite texels and HDR sun luminance > 1.5', () => {
    const palette = new PlasticPalette();
    const env = palette.getEnvironmentTexture();
    const data = env.image.data as Uint16Array;
    let maxLum = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = THREE.DataUtils.fromHalfFloat(data[i]);
      const g = THREE.DataUtils.fromHalfFloat(data[i + 1]);
      const b = THREE.DataUtils.fromHalfFloat(data[i + 2]);
      expect(Number.isFinite(r)).toBe(true);
      expect(Number.isFinite(g)).toBe(true);
      expect(Number.isFinite(b)).toBe(true);
      const lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
      if (lum > maxLum) maxLum = lum;
    }
    expect(maxLum).toBeGreaterThan(1.5);
    palette.dispose();
  });

  it('builds GoldenHourSky with unit low-elevation sun, MeshBasicNodeMaterial and quality switching', () => {
    expect(GOLDEN_HOUR_SUN_DIR.length()).toBeCloseTo(1.0, 4);
    expect(GOLDEN_HOUR_SUN_DIR.y).toBeGreaterThan(0.15);
    expect(GOLDEN_HOUR_SUN_DIR.y).toBeLessThan(0.38);

    const sky = new GoldenHourSky();
    expect(sky.mesh.material).toBeInstanceOf(THREE.MeshBasicNodeMaterial);
    expect((sky.mesh.geometry as THREE.SphereGeometry).parameters.radius).toBeGreaterThanOrEqual(300);
    sky.setQuality('low');
    expect(sky.mesh.material).toBeInstanceOf(THREE.MeshBasicNodeMaterial);
    sky.setQuality('high');
    sky.setQuality('ultra');
    sky.update(12.5);
    sky.dispose();
  });

  it('builds all 52 skyscrapers across 3 skyline layers and full ArenaBuilder cleanly in Node', () => {
    const bp = createBrickboxArena();
    expect(bp.skyscrapers.length).toBe(52);
    const avgDist = (layer: 1 | 2 | 3) => {
      const group = bp.skyscrapers.filter((s) => s.layer === layer);
      expect(group.length).toBeGreaterThanOrEqual(16);
      return group.reduce((acc, s) => acc + Math.hypot(s.x, s.z), 0) / group.length;
    };
    const d1 = avgDist(1);
    const d2 = avgDist(2);
    const d3 = avgDist(3);
    expect(d2).toBeGreaterThan(d1);
    expect(d3).toBeGreaterThan(d2);

    const cityGroup = new THREE.Group();
    const skyline = new CitySkylineBuilder();
    skyline.build(bp.skyscrapers, cityGroup);
    expect(cityGroup.children.length).toBeGreaterThanOrEqual(6);
    for (const child of cityGroup.children) {
      expect(child).toBeInstanceOf(THREE.InstancedMesh);
    }
    skyline.update(5.0);
    skyline.dispose();

    const geom = new BrickGeometryFactory();
    const palette = new PlasticPalette();
    const builder = new ArenaBuilder(geom, palette);
    const world = new WorldCollider();
    builder.build(bp, world);
    builder.setQuality('ultra');
    builder.setQuality('low');
    builder.update(0.016, 4.0);
    builder.dispose();
    palette.dispose();
    geom.dispose();
  });

  it('enforces Paso 3.0 Golden Hour 10-15 deg sun and NW corner desaturated art-direction palette', () => {
    const sunElevDeg = (Math.asin(GOLDEN_HOUR_SUN_DIR.y) * 180) / Math.PI;
    expect(sunElevDeg).toBeGreaterThanOrEqual(10);
    expect(sunElevDeg).toBeLessThanOrEqual(15);

    const palette = new PlasticPalette();
    const adNames = [
      'adGraphite',
      'adConcrete',
      'adConcreteDark',
      'adSand',
      'adAmber',
      'adCyanMuted',
      'adGlass',
    ] as const;
    for (const name of adNames) {
      const m = palette.get(name);
      expect(m.isMeshPhysicalNodeMaterial).toBe(true);
    }
    expect(palette.get('adCyanMuted').emissiveIntensity).toBeLessThanOrEqual(1.2);
    palette.dispose();

    const bp = createBrickboxArena();
    const nwMagenta = bp.neonStrips.filter(
      (s) => s.x < -2 && s.z < -2 && s.color === 'neonMagenta',
    );
    expect(nwMagenta.length).toBe(0);
    const nwArtStrips = bp.neonStrips.filter(
      (s) => s.x < -2 && s.z < -2 && (s.color === 'adCyanMuted' || s.color === 'adAmber'),
    );
    expect(nwArtStrips.length).toBeGreaterThanOrEqual(3);
  });
});
